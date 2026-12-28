export type PrintPaperSettings = {
  printMedium?: 'designed' | 'preprinted';
  letterpadMargins?: { top: number; bottom: number; left: number; right: number };
};

export function PrintPaperControls({ kind, label, value, onChange }: {
  kind: string; label: string; value: PrintPaperSettings;
  onChange: (value: PrintPaperSettings) => void;
}) {
  const margins = value.letterpadMargins ?? { top: 40, bottom: 25, left: 15, right: 15 };
  return <>
    <div className="field">
      <label htmlFor={`print-paper-${kind}`}>{label} printing paper</label>
      <select id={`print-paper-${kind}`} className="input" value={value.printMedium ?? 'designed'} onChange={e => onChange({ ...value, printMedium: e.target.value as 'designed' | 'preprinted' })}>
        <option value="designed">Plain paper — full firm design</option>
        <option value="preprinted">Preprinted letter pad — details only</option>
      </select>
      <small>Full design uses the document's saved layout. Letter-pad mode omits the firm's logo, name, contact header and decorative background.</small>
    </div>
    {value.printMedium === 'preprinted' && <>
      <p>Reserve blank space to match your physical A4 letter pad on every page. Print at actual size (100%). Preview and normal PDF downloads use this mode; original and exact print-history revisions remain unchanged.</p>
      <div className="form-grid">
        {(['top', 'bottom', 'left', 'right'] as const).map(edge => <div className="field" key={edge}>
          <label htmlFor={`letterpad-${kind}-${edge}`}>{label} {edge} blank space (mm)</label>
          <input id={`letterpad-${kind}-${edge}`} className="input" type="number" step="0.5"
            min={edge === 'top' ? 15 : 10} max={edge === 'top' ? 65 : edge === 'bottom' ? 50 : 30}
            value={Number.isFinite(margins[edge]) ? margins[edge] : ''} onChange={e => onChange({ ...value, letterpadMargins: { ...margins, [edge]: e.target.value === '' ? NaN : Number(e.target.value) } })}/>
        </div>)}
      </div>
    </>}
  </>;
}
