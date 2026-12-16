/** Synthetic contract examples only; no database, filesystem, network or private records. */
import type { TemplateLayout,Block } from './template-schema.js';
import type { PrintContext } from './print-contract.js';
import type { PrintKind } from './primitives.js';
export function syntheticLayout(kind: PrintKind = 'bills'):TemplateLayout {
  const dc=kind==='delivery-challans';
  return {
    schema:'union-traders.document-template',schemaVersion:1,fieldRegistryVersion:1,name:`Synthetic ${kind}`,documentKind:kind,
    page:{size:'A4',orientation:'portrait',margins:{top:44,right:44,bottom:44,left:44},headerHeight:60,footerHeight:24},
    theme:{fontFamily:'Helvetica',fontSize:10,color:'#10263f',accentColor:'#c58b24',spacing:8},
    bands:{header:{repeat:'everyPage',blocks:[{id:'firm-name',type:'field',binding:'firm.name',format:'text'}]},footer:{repeat:'everyPage',blocks:[{id:'page-number',type:'field',binding:'page.number',format:'integer'}]}},
    body:[{id:'title',type:'field',binding:'document.title',format:'text'},{id:'number',type:'field',binding:'document.number',format:'text'},
      {id:'date',type:'field',binding:'document.date',format:'date'},{id:'customer',type:'field',binding:'customer.name',format:'text'},
      {id:'po',type:'field',binding:'purchaseOrder.number',format:'text',empty:'hide'},
      {id:'items',type:'itemsTable',source:'items',repeatHeader:true,splitTallRows:true,columns:[
        {binding:'items[].description',label:'Description',width:5,format:'text'},{binding:'items[].quantity',label:'Qty',width:1,format:'quantity'},
        ...(!dc?[{binding:'items[].unitPrice',label:'Unit price',width:2,format:'money'},{binding:'items[].taxAmount',label:'Tax',width:2,format:'money'},{binding:'items[].lineTotal',label:'Amount',width:2,format:'money'}] as const:[]),
      ]},...(!dc?[{id:'totals',type:'totals',bindings:['totals.subtotal','totals.tax','totals.grandTotal'],keepTogether:true}] as Block[]:[]),
      {id:'remarks',type:'field',binding:'document.remarks',format:'text',empty:'hide'},
    ],
  };
}
export function syntheticPrintContext(kind:PrintKind='bills',legacy=false):PrintContext{
  const dc=kind==='delivery-challans';
  const settings={layout:'standard' as const,fontFamily:'Helvetica' as const,accentColor:'#c58b24',showPrice:!dc,showTax:!dc,showTotals:!dc,showQuantity:true,showPo:true,showRemarks:true,showReceivedBy:false,showAuthorizedBy:false,header:'',footer:'Synthetic terms',receivedByLabel:'Received by',authorizedByLabel:'Authorized by'};
  return {
    contractVersion:1,fieldRegistryVersion:1,mode:'saved',
    provenance:{firmId:'fixture-firm',documentId:'fixture-document',transactionId:kind==='quotations'?null:'fixture-transaction',recordSnapshotId:'fixture-record-revision',printSnapshotId:'fixture-print-1',originalPrintSnapshotId:'fixture-print-1',printRevision:1,capturedAt:'2026-12-13T00:00:00Z',historicalAppearanceUnknown:false,captureKind:'first-save',parentPrintSnapshotId:null,reason:null},
    document:{kind,title:kind,number:'SYNTHETIC-001',date:'2026-12-13',status:'Draft',remarks:'Synthetic fixture only'},
    firm:{name:'Synthetic firm',address:'Synthetic address',phone:null,email:null,taxNumber:null,logo:{assetId:'fixture-logo',sha256:'a'.repeat(64)}},
    customer:{name:'Synthetic customer'},purchaseOrder:{number:null,date:null},
    items:[{description:'Synthetic work',quantity:'2.000000',unitPrice:'10.00',taxRate:'10.000000',taxAmount:'2.00',lineTotal:'22.00'}],
    totals:{subtotal:'20.00',tax:'2.00',grandTotal:'22.00'},format:{currency:'PKR',moneyPlaces:2,locale:'en-PK',timezone:'Asia/Karachi'},
    policy:{showPrices:!dc,showTax:!dc,showTotals:!dc},presentation:{header:'',footer:'Synthetic terms',receivedByLabel:'Received by',authorizedByLabel:'Authorized by'},
    dependencies:[{identity:'fixture-logo',sha256:'a'.repeat(64),role:'logo',mediaType:'image/png',compatibilityVersion:'1'},{identity:'Helvetica',sha256:'b'.repeat(64),role:'builtin-font',mediaType:'application/x-pdfkit-builtin-font',compatibilityVersion:'1'}],
    rendering:legacy?{mode:'legacy',legacySettings:settings,builtinLayoutId:'standard',layoutHash:'c'.repeat(64),rendererVersion:'legacy-pdfkit-v1',templateSchemaVersion:1}:{mode:'custom',publishedVersionId:'fixture-version',publishedVersionOrdinal:1,templateName:'Synthetic template',templateHash:'c'.repeat(64),rendererVersion:'studio-pdfkit-v1',templateSchemaVersion:1},
  };
}
export function syntheticLongContext(kind:PrintKind='bills') {
  const context=syntheticPrintContext(kind);
  context.items=Array.from({length:100},(_,i)=>({...context.items[0],description:`Synthetic row ${i}: `+'Long specification '.repeat(60)}));
  // Explicit fixture values, not an alternative commercial calculation service.
  context.totals={subtotal:'2000.00',tax:'200.00',grandTotal:'2200.00'};
  return context;
}
export function syntheticInvalidLayouts(kind:PrintKind) {
  return {
    unsupportedVersion:{...syntheticLayout(kind),schemaVersion:2},
    invalidBinding:{...syntheticLayout(kind),body:[{id:'unsafe',type:'field',binding:'customer.password',format:'text'}]},
    hostileJson:'{"__proto__":{"polluted":true},"schemaVersion":1}',
    malformedJson:'{"schema":',
  };
}
