// Minimal OOXML workbook with inline strings. Text is never evaluated as a formula.
type Value=string|number|null;
const utf=new TextEncoder();
function crc32(data:Uint8Array){let crc=0xffffffff;for(const b of data){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}return (crc^0xffffffff)>>>0}
function zip(parts:Record<string,string>){
 const local:Uint8Array<ArrayBuffer>[]=[],central:Uint8Array<ArrayBuffer>[]=[];let offset=0,centralSize=0;
 for(const [name,xml] of Object.entries(parts)){
  const path=utf.encode(name),data=utf.encode(xml),crc=crc32(data);
  const entry=new Uint8Array(30+path.length),v=new DataView(entry.buffer);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,path.length,true);entry.set(path,30);
  const header=new Uint8Array(46+path.length),h=new DataView(header.buffer);h.setUint32(0,0x02014b50,true);h.setUint16(4,20,true);h.setUint16(6,20,true);h.setUint32(16,crc,true);h.setUint32(20,data.length,true);h.setUint32(24,data.length,true);h.setUint16(28,path.length,true);h.setUint32(42,offset,true);header.set(path,46);
  local.push(entry,data);central.push(header);offset+=entry.length+data.length;centralSize+=header.length;
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,central.length,true);e.setUint16(10,central.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
 return new Blob([...local,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
const esc=(s:string)=>s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
export function workbook(sheets:{name:string;rows:Value[][]}[]){
 const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',sheetNs='http://schemas.openxmlformats.org/spreadsheetml/2006/main',pack='http://schemas.openxmlformats.org/package/2006/relationships';
 const parts:Record<string,string>={'[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>',
 '_rels/.rels':'<Relationships xmlns="'+pack+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':'<workbook xmlns="'+sheetNs+'" xmlns:r="'+rel+'"><sheets>'+sheets.map((s,i)=>'<sheet name="'+esc(s.name.slice(0,31))+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets></workbook>',
 'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+pack+'">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+rel+'/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'</Relationships>'};
 sheets.forEach((s,i)=>{parts['xl/worksheets/sheet'+(i+1)+'.xml']='<worksheet xmlns="'+sheetNs+'"><cols><col min="1" max="1" width="35" customWidth="1"/><col min="2" max="12" width="24" customWidth="1"/></cols><sheetData>'+s.rows.map((row,n)=>'<row r="'+(n+1)+'">'+row.map((v,k)=>{const pos=String.fromCharCode(65+k)+(n+1);return typeof v==='number'?'<c r="'+pos+'"><v>'+v+'</v></c>':'<c r="'+pos+'" t="inlineStr"><is><t xml:space="preserve">'+esc(String(v??''))+'</t></is></c>'}).join('')+'</row>').join('')+'</sheetData></worksheet>'});
 return zip(parts);
}
