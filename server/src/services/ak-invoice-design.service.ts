import { validateTemplate, type Block, type TemplateLayout } from '../shared/document-studio/index.js';

export const AK_INVOICE_TEMPLATE_NAME = 'A.K. Monochrome Sales Invoice';

/** Reference-inspired flow layout. Every commercial value is a supported binding;
 * no sample addresses, tax registrations or financial values are embedded. */
export function akInvoiceLayout(): TemplateLayout {
  const field = (id: string, binding: Extract<Block, {type:'field'}>['binding'],
    options: Partial<Extract<Block, {type:'field'}>> = {}): Block =>
    ({id, type:'field', binding, format:'text', empty:'hide', ...options});
  const text = (id: string, value: string, size = 9): Block =>
    ({id, type:'text', text:value, style:{fontSize:size, bold:true}});
  const rule = (id: string, width: number): Block =>
    ({id, type:'rule', width, thickness:.6, color:'#333333'});
  const moneyRow = (id: string, label: string, binding: 'totals.subtotal'|'totals.tax'|'totals.grandTotal', bold = false): Block => ({
    id, type:'row', columns:[
      {width:1, blocks:[{id:id+'-label', type:'text', text:label, style:{bold, fontSize:9}}]},
      {width:1.6, blocks:[field(id+'-value',binding,{format:'money', style:{align:'right',bold,fontSize:9}})]},
    ],
  });
  const layout: TemplateLayout = {
    schema:'union-traders.document-template',schemaVersion:1,fieldRegistryVersion:1,
    name:AK_INVOICE_TEMPLATE_NAME,documentKind:'invoices',
    page:{size:'A4',orientation:'portrait',margins:{top:34,right:44.14,bottom:30,left:44.14},headerHeight:0,footerHeight:20},
    theme:{fontFamily:'Helvetica',fontSize:9,color:'#111111',accentColor:'#888888',spacing:7},
    bands:{header:{repeat:'everyPage',blocks:[]},footer:{repeat:'everyPage',blocks:[
      {id:'pages',type:'row',columns:[
        {width:1,blocks:[field('footer-number','document.number',{style:{fontSize:7}})]},
        {width:1,blocks:[field('page','page.number',{format:'integer',label:'Page',style:{fontSize:7,align:'right'}})]},
      ]},
    ]}},
    body:[
      {id:'heading',type:'row',columns:[
        {width:1.25,blocks:[field('firm','firm.name',{style:{bold:true,fontSize:17}}),
          field('address','firm.address',{style:{fontSize:8}}),field('ntn','firm.taxNumber',{label:'NTN',style:{fontSize:8}})]},
        {width:1,blocks:[field('title','document.title',{style:{align:'right',fontSize:18,bold:true}}),
          field('number','document.number',{label:'Invoice',style:{align:'right',bold:true,fontSize:10}}),
          field('date','document.date',{format:'date',label:'Date',style:{align:'right',fontSize:9}})]},
      ]},
      rule('heading-rule',507),
      {id:'parties',type:'row',columns:[
        {width:1,blocks:[text('seller-label','SELLER'),
          field('seller-name','firm.name',{style:{bold:true}}),
          field('phone','firm.phone',{label:'Phone',style:{fontSize:8}}),
          field('email','firm.email',{label:'Email',style:{fontSize:8}})]},
        {width:1,blocks:[text('buyer-label','BUYER'),
          field('buyer-name','customer.name',{style:{bold:true}}),
          field('po','purchaseOrder.number',{label:'PO reference'}),
          field('po-date','purchaseOrder.date',{label:'PO date',format:'date'})]},
      ]},
      rule('party-rule',507),
      {id:'items',type:'itemsTable',source:'items',repeatHeader:true,splitTallRows:true,style:{fontSize:8},columns:[
        {binding:'items[].description',label:'DESCRIPTION',width:4.2,format:'text'},
        {binding:'items[].quantity',label:'QTY',width:.7,format:'quantity'},
        {binding:'items[].unitPrice',label:'UNIT PRICE',width:1.55,format:'money'},
        {binding:'items[].taxRate',label:'TAX RATE',width:.9,format:'percent'},
        {binding:'items[].taxAmount',label:'TAX AMOUNT',width:1.55,format:'money'},
        {binding:'items[].lineTotal',label:'TOTAL',width:1.7,format:'money'},
      ]},
      {id:'summary',type:'row',columns:[
        {width:1,blocks:[{id:'summary-space',type:'spacer',height:2}]},
        {width:1,blocks:[moneyRow('subtotal','Subtotal','totals.subtotal'),moneyRow('tax','Tax total','totals.tax'),
          rule('total-rule',253.5),moneyRow('total','Grand total','totals.grandTotal',true)]},
      ]},
      field('remarks','document.remarks',{style:{fontSize:8}}),
    ],
  };
  const checked = validateTemplate(layout);
  if (!checked.success) throw new Error('A.K. invoice layout invalid: '+JSON.stringify(checked.errors));
  return checked.data;
}
