export type PrintPaperSettings = {
  documentLayout?: 'assigned' | 'bordered-v1' | 'reference-v1' | 'umer-v1' | 'ak-sections-v1' | 'four-star-v1';
  printMedium?: 'designed' | 'preprinted';
  letterpadMargins?: { top: number; bottom: number; left: number; right: number };
};

export function PrintPaperControls({ kind, label, value, onChange }: {
  kind: string; label: string; value: PrintPaperSettings;
  onChange: (value: PrintPaperSettings) => void;
}) {
  const margins = value.letterpadMargins ?? { top: 40, bottom: 25, left: 15, right: 15 };
  return <>
    {['bills','invoices','delivery-challans'].includes(kind)&&<div className="field">
      <label htmlFor={`document-layout-${kind}`}>{label} document format</label>
      <select id={`document-layout-${kind}`} className="input" value={value.documentLayout??'assigned'} onChange={e=>onChange({...value,documentLayout:e.target.value as PrintPaperSettings['documentLayout']})}>
        <option value="assigned">Assigned firm design</option>
        {kind==='bills'&&<option value="four-star-v1">Four Star separate goods and works Bill</option>}
        <option value="umer-v1">Umer monochrome layout (boxed details and horizontal totals)</option>
        <option value="bordered-v1">{kind==='bills'?'Bordered itemized Bill':kind==='invoices'?'Bordered bill-level sales tax Invoice':'Bordered Delivery Challan (items and quantities)'}</option>
        {kind!=='delivery-challans'&&<option value="ak-sections-v1">A.K. split Bill / GST-only Invoice</option>}
        {kind!=='delivery-challans'&&<option value="reference-v1">Reference Seller / Buyer layout with {kind==='bills'?'Bill item table':'Invoice tax-summary table'}</option>}
      </select>
      <small>Applies to normal previews and PDFs on either paper type. Original and exact print-history PDFs remain unchanged.</small>
    </div>}
    <div className="field">
      <label htmlFor={`print-paper-${kind}`}>{label} printing paper</label>
      <select id={`print-paper-${kind}`} className="input" value={value.printMedium ?? 'designed'} onChange={e => onChange({ ...value, printMedium: e.target.value as 'designed' | 'preprinted' })}>
        <option value="designed">Plain paper — full firm design</option>
        <option value="preprinted">Preprinted letter pad — details only</option>
      </select>
      <small>{(value.documentLayout==='reference-v1'||value.documentLayout==='ak-sections-v1')?'Plain paper includes the firm header. Letter-pad mode omits only the top firm header; Seller and Buyer boxes remain printed.':"Full design uses the document's saved layout. Letter-pad mode omits the firm's logo, name, contact header and decorative background."}</small>
    </div>
    {value.printMedium === 'preprinted' && <>
      <p>Reserve blank space to match your physical A4 letter pad on every page. Print at actual size (100%). Preview and normal PDF downloads use this mode; original and exact print-history revisions remain unchanged.</p>
      <div className="form-grid">
        {(['top', 'bottom', 'left', 'right'] as const).map(edge => <div className="field" key={edge}>
          <label htmlFor={`letterpad-${kind}-${edge}`}>{label} {edge} blank space (mm)</label>
          <input id={`letterpad-${kind}-${edge}`} className="input" type="number" step="0.5"
            min={edge === 'top' ? 15 : 10} max={edge === 'top' ? undefined : edge === 'bottom' ? 50 : 30}
            value={Number.isFinite(margins[edge]) ? margins[edge] : ''} onChange={e => onChange({ ...value, letterpadMargins: { ...margins, [edge]: e.target.value === '' ? NaN : Number(e.target.value) } })}/>
        </div>)}
      </div>
    </>}
  </>;
}
