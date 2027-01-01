import {inflateSync} from 'node:zlib';
// Extract the renderer's built-in Latin font text for financial/template checks.
export function pdfText(buffer:Buffer){
  const source=buffer.toString('latin1');let text='';
  for(const match of source.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)){
    let stream:Buffer;try{stream=inflateSync(Buffer.from(match[1],'latin1'));}catch{try{stream=inflateSync(Buffer.from(match[1]+'\r','latin1'));}catch{stream=Buffer.from(match[1],'latin1');}}
    for(const hex of stream.toString('latin1').matchAll(/<([a-f0-9]+)>/gi))text+=Buffer.from(hex[1],'hex').toString('latin1');
  }return text;
}
