"""Synthetic light-header PO regressions; no business data or database access."""
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import numpy as np
from PIL import Image, ImageDraw, ImageFont
import buildtrack_ocr as engine


def synthetic_po(rows=1, scale=1):
    image = Image.new('RGB', (1600, 1400), 'white')
    draw = ImageDraw.Draw(image)
    for name in ('DejaVuSans.ttf', 'C:/Windows/Fonts/arial.ttf'):
        try:
            font = ImageFont.truetype(name, 17)
            break
        except OSError:
            continue
    else:
        raise RuntimeError('A scalable test font is required')
    xs = [30 + j * 154 for j in range(11)]
    top, header_bottom = 300, 380
    bottom = header_bottom + rows * 80
    draw.rectangle((xs[0], top, xs[-1], header_bottom), fill='#e5edf5')
    for x in xs:
        draw.line((x, top, x, bottom), fill='#dddddd', width=2)
    for y in [top, header_bottom] + [header_bottom + (i + 1) * 80 for i in range(rows)]:
        draw.line((xs[0], y, xs[-1], y), fill='#dddddd', width=2)
    headers = ['Item\nDescription', 'Specification(s)', 'Unit of\nMeasure', 'Pack Size',
               'Price', 'Quantity', 'Amount', 'Tax Amount', 'Delivery\nDate', 'Quoted Delivery\nDate']
    for j, label in enumerate(headers):
        draw.multiline_text((xs[j] + 8, top + 15), label, font=font, fill='black', spacing=4)
    for i in range(rows):
        values = ['Stationery', 'Test paper', 'EACH', '1', 'PKR.\n1,250.25', '4',
                  'PKR.\n5,001.00', 'PKR.\n900.18', 'Dec 29, 2026', 'Dec 28, 2026']
        for j, value in enumerate(values):
            draw.multiline_text((xs[j] + 8, header_bottom + i * 80 + 15), value, font=font, fill='black', spacing=4)
    from decimal import Decimal
    for i, (label, amount) in enumerate([('Total Amount Exclusive of Tax', '5001.00'),
                                       ('Total Tax Amount', '900.18'),
                                       ('Total Amount Inclusive of Tax', '5901.18')]):
        y = bottom + 22 + i * 38
        draw.text((xs[5], y), label, font=font, fill='black')
        draw.text((xs[9], y), format(Decimal(amount) * rows, '.2f'), font=font, fill='black')
    if scale != 1:
        image = image.resize((image.width * scale, image.height * scale))
    return image


class LightHeaderPoTests(unittest.TestCase):
    def test_single_and_multiple_row_boundaries_at_two_scales(self):
        for count in (1, 3):
            for scale in (1, 2):
                with self.subTest(rows=count, scale=scale):
                    detected = engine.detect_light_header_grid(np.array(synthetic_po(count, scale).convert('L')))
                    self.assertIsNotNone(detected)
                    xs, ys, info = detected
                    self.assertEqual(len(xs), 11)
                    self.assertEqual(len(ys) - 2, count)
                    self.assertEqual(info['method'], 'light_header_and_body_rules')

    def test_blank_and_header_without_body_are_rejected(self):
        self.assertIsNone(engine.detect_light_header_grid(np.full((800, 1200), 255, np.uint8)))
        image = synthetic_po()
        ImageDraw.Draw(image).rectangle((0, 381, 1599, 1399), fill='white')
        self.assertIsNone(engine.detect_light_header_grid(np.array(image.convert('L'))))

    def test_unrecognized_financial_headers_do_not_get_positional_fallback(self):
        gray = np.array(synthetic_po().convert('L'))
        detected = engine.detect_light_header_grid(gray)
        labels = ['Item Description', 'Specification', 'Unit of Measure', 'Pack Size',
                  'Price', 'Quantity', 'Amount', 'Tax Amount', 'Delivery Date', 'Quoted Delivery Date']
        for missing in (4, 7, 9):
            with self.subTest(missing=labels[missing]):
                evidence = {str(i): {'value': 'Other' if i == missing else label, 'candidates': []}
                            for i, label in enumerate(labels)}
                with patch.object(engine, 'recognize', return_value=evidence):
                    self.assertIsNone(engine.purchase_dark_header(gray, detected))

    def check_financials(self, doc, count):
        self.assertEqual(doc['type'], 'purchase_order')
        self.assertEqual(len(doc['rows']), count)
        self.assertTrue(doc['manual_review_required'])
        for row in doc['rows']:
            for key, expected in [('price', '1250.25'), ('quantity', '4'), ('amount', '5001.00'), ('tax', '900.18')]:
                self.assertEqual(row[key], expected)
        self.assertTrue(all(doc['validation'].values()), doc['validation'])
        for key, evidence in doc['field_evidence'].items():
            if key.endswith(('.price', '.amount', '.tax', '.quantity')) or key.startswith('total.'):
                self.assertIn(evidence['value'], [c['value'] for c in evidence['candidates']])

    def test_real_ocr_single_and_multiple_rows_with_footer_totals(self):
        for count in (1, 3):
            with self.subTest(rows=count):
                doc = engine.purchase(np.array(synthetic_po(count).convert('L')))
                self.check_financials(doc, count)
                self.assertEqual(doc['totals']['grand_total'], '5901.18' if count == 1 else '17703.54')

    def test_scanned_pdf_contract(self):
        with tempfile.TemporaryDirectory(prefix='uts-light-po-') as scratch:
            path = Path(scratch) / 'synthetic.pdf'
            synthetic_po().save(path, 'PDF', resolution=72)
            result = engine.process_pdf(path)
        self.check_financials(result['document'], 1)
        self.assertTrue(result['manual_review_required'])
        self.assertFalse(result['auto_post_allowed'])

    def test_authenticated_stdio_scanned_pdf_contract_and_cleanup(self):
        from test_stdio_worker import Worker
        with tempfile.TemporaryDirectory(prefix='uts-light-ipc-') as scratch:
            path = Path(scratch) / 'synthetic.pdf'
            synthetic_po().save(path, 'PDF', resolution=72)
            worker = Worker()
            try:
                result = worker.extract(path)
                self.check_financials(result['document'], 1)
                self.assertTrue(result['manual_review_required'])
                self.assertFalse(result['auto_post_allowed'])
            finally:
                worker.close()
            self.assertFalse(worker.scratch.exists())


if __name__ == '__main__':
    unittest.main(verbosity=2)
