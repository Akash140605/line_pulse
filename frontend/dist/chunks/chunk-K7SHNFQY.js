import{e as v}from"./chunk-EUSFUC7L.js";v();var c=[[0,0,0,0,null,0],[0,2,0,0,"left",0],[0,3,0,0,"left",0],[0,1,2,1,"left",0],[0,0,0,1,"left",0],[0,5,3,1,"center",1],[0,0,0,1,"left",0],[0,1,0,1,"left",0],[164,0,0,1,"right",0],[165,0,0,1,"right",0],[166,0,0,1,"right",0],[0,0,0,1,"center",0],[165,1,5,1,"right",0],[165,1,6,1,"right",0],[0,4,0,0,"left",1],[0,1,2,1,"right",0],[165,1,2,1,"right",0]],T=6,A=13,E=c.length;for(let e=T;e<=A;e++){let[t,r,o,n,l,d]=c[e];c.push([t,r,o===0?4:o,n,l,d])}var b=c.length;c.push([0,0,0,1,"left",1],[0,0,4,1,"left",1],[164,1,2,1,"right",0],[164,1,5,1,"right",0]);var S=c.length,k=[["hprHead",0,7,7,"center",1],["hprText",0,6,0,"left",1],["hprCenter",0,6,0,"center",1],["hprInt",1,6,0,"center",0],["hprDec",2,6,0,"center",0],["hprPct",10,6,0,"center",0],["hprRs",167,6,0,"center",0],["hprDate",168,6,0,"center",0],["hprTextB",0,7,0,"left",0],["hprIntB",1,7,0,"center",0],["hprDecB",2,7,0,"center",0],["hprPctB",10,7,0,"center",0],["hprRsB",167,7,0,"center",0],["hprLabel",0,7,0,"left",0],["hprTotal",0,7,2,"center",0],["hprTotalDec",2,7,2,"center",0],["hprTotalPct",10,7,2,"center",0],["hprTotalRs",167,7,2,"center",0],["hprInput",0,7,7,"center",0],["hprTitle",0,2,0,"left",0],["hprNote",0,4,0,"left",0],["hprDateB",168,7,0,"center",0],["hprHeadDate",168,7,7,"center",0],["hprLink",0,8,0,"left",0],["rwDate",169,0,0,"center",0],["rwInt",1,0,0,"center",0],["rwIntB",1,1,0,"center",0],["rwText",0,0,0,"left",0]];for(let[e,t,r,o,n,l]of k)c.push([t,r,o,e==="hprTitle"||e==="hprNote"?0:1,n,l]);var D=c.length,R=[["gEmpty",0,0,0,"center",0],["gPlan",0,0,8,"center",0],["gDone",0,0,9,"center",0],["gWip",0,0,10,"center",0],["gLate",0,0,11,"center",0],["gToday",0,0,12,"center",0],["gDeadline",0,0,13,"center",0],["gDate",169,0,0,"center",0],["gPct",9,1,0,"center",0],["gHeadDay",0,5,3,"center",0],["gGroup",0,1,2,"left",0],["gGroupDate",169,1,2,"center",0],["gGroupPct",9,1,2,"center",0],["gText",0,0,0,"left",1],["gTextC",0,0,0,"center",0],["gPhase",0,0,14,"center",0],["gOff",0,0,15,"center",0],["gHeadToday",0,5,11,"center",0]];for(let[e,t,r,o,n,l]of R)c.push([t,r,o,1,n,l]);var w=c.length;c.push([0,1,5,1,"center",0],[0,0,8,1,"center",0],[0,1,6,1,"center",0]);var B=Object.fromEntries(R.map(([e],t)=>[e,D+t])),z=Object.fromEntries(k.map(([e],t)=>[e,S+t])),I={title:1,subtitle:2,metaLabel:3,metaValue:4,head:5,text:6,textBold:7,int:8,dec1:9,signed1:10,center:11,valueA:12,valueB:13,note:14,totalLabel:15,totalValue:16,wrap:b,totalInt:b+2,intA:b+3,...z,...B,accFill:w,accSee:w+1,accTick:w+2},U={wrap:b+1},V=e=>{if(U[e]!=null)return U[e];let t=I[e];return t>=T&&t<=A?E+(t-T):t},P=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="6"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="0.0"/><numFmt numFmtId="166" formatCode="+0.0;-0.0;0.0"/><numFmt numFmtId="167" formatCode="&quot;\u20B9&quot; #,##0;-&quot;\u20B9&quot; #,##0;&quot;-&quot;"/><numFmt numFmtId="168" formatCode="d-mmm"/><numFmt numFmtId="169" formatCode="d-mmm-yy"/></numFmts>
<fonts count="9">
<font><sz val="10"/><name val="Arial"/><family val="2"/></font>
<font><b/><sz val="10"/><name val="Arial"/><family val="2"/></font>
<font><b/><sz val="15"/><color rgb="FF0F172A"/><name val="Arial"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FF1E3A8A"/><name val="Arial"/><family val="2"/></font>
<font><i/><sz val="9"/><color rgb="FF475569"/><name val="Arial"/><family val="2"/></font>
<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/><family val="2"/></font>
<font><sz val="9"/><name val="Arial"/><family val="2"/></font>
<font><b/><sz val="9"/><name val="Arial"/><family val="2"/></font>
<font><b/><u/><sz val="9"/><color rgb="FF0563C1"/><name val="Arial"/><family val="2"/></font>
</fonts>
<fills count="16">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFCCFBF1"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFEDE9FE"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFFFF00"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFBFDBFE"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF22C55E"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF59E0B"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFEF4444"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFECACA"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF0B2A55"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFEEF0F3"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FF64748B"/></left><right style="thin"><color rgb="FF64748B"/></right><top style="thin"><color rgb="FF64748B"/></top><bottom style="thin"><color rgb="FF64748B"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${c.length}">
${c.map(([e,t,r,o,n,l])=>`<xf numFmtId="${e}" fontId="${t}" fillId="${r}" borderId="${o}" xfId="0"${e?' applyNumberFormat="1"':""} applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${n?` horizontal="${n}"`:""}${l?' wrapText="1"':""}/></xf>`).join(`
`)}
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`,f=e=>String(e).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"");function $(e){let t="";for(let r=e+1;r>0;r=Math.floor((r-1)/26))t=String.fromCharCode(65+(r-1)%26)+t;return t}function _(e,t,r){if(e==null)return"";let o=`${$(r)}${t}`,n=typeof e.s=="number"?e.s:I[e.s]??0,l=e.v;return e.f?typeof l=="string"&&l!==""?`<c r="${o}" s="${n}" t="str"><f>${f(e.f)}</f><v>${f(l)}</v></c>`:`<c r="${o}" s="${n}"><f>${f(e.f)}</f>${typeof l=="number"&&Number.isFinite(l)?`<v>${l}</v>`:""}</c>`:l==null||l===""?`<c r="${o}" s="${n}"/>`:typeof l=="number"&&Number.isFinite(l)?`<c r="${o}" s="${n}"><v>${l}</v></c>`:`<c r="${o}" s="${n}" t="inlineStr"><is><t xml:space="preserve">${f(l)}</t></is></c>`}function L(e){let t=Math.max(1,...e.rows.map(i=>i?.length||0),e.cols?.length||0),r=`${$(t-1)}${Math.max(1,e.rows.length)}`,o=e.freezeRow&&e.freezeCol?`<pane xSplit="${e.freezeCol}" ySplit="${e.freezeRow}" topLeftCell="${$(e.freezeCol)}${e.freezeRow+1}" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="${$(e.freezeCol)}${e.freezeRow+1}" sqref="${$(e.freezeCol)}${e.freezeRow+1}"/>`:e.freezeRow?`<pane ySplit="${e.freezeRow}" topLeftCell="A${e.freezeRow+1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${e.freezeRow+1}" sqref="A${e.freezeRow+1}"/>`:"",n=(e.cols||[]).map((i,u)=>`<col min="${u+1}" max="${u+1}" width="${i.width||12}" customWidth="1"/>`).join(""),l=e.rows.map((i,u)=>{let x=u+1,s=e.rowHeights?.[x]?` ht="${e.rowHeights[x]}" customHeight="1"`:"";return`<row r="${x}"${s}>${(i||[]).map((g,F)=>_(g,x,F)).join("")}</row>`}).join(""),d=e.merges?.length?`<mergeCells count="${e.merges.length}">${e.merges.map(i=>`<mergeCell ref="${i}"/>`).join("")}</mergeCells>`:"",p=e.autoFilter?`<autoFilter ref="${e.autoFilter}"/>`:"",y=e.links?.length?`<hyperlinks>${e.links.map(i=>`<hyperlink ref="${i.ref}" location="${f(i.to)}"${i.tip?` tooltip="${f(i.tip)}"`:""} display="${f(i.tip||i.to)}"/>`).join("")}</hyperlinks>`:"",h=e.footer?`<headerFooter><oddFooter>${f(e.footer)}</oddFooter></headerFooter>`:"";return`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:${r}"/>
<sheetViews><sheetView workbookViewId="0" showGridLines="0">${o}</sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
${n?`<cols>${n}</cols>`:""}
<sheetData>${l}</sheetData>
${p}${d}${y}
<printOptions horizontalCentered="1"/>
<pageMargins left="0.3" right="0.3" top="0.4" bottom="0.55" header="0.2" footer="0.25"/>
<pageSetup paperSize="9" orientation="${e.portrait?"portrait":"landscape"}" fitToWidth="1" fitToHeight="0"/>
${h}
</worksheet>`}function N(e){let t=e.map((o,n)=>`<sheet name="${f(o.name)}" sheetId="${n+1}" r:id="rId${n+1}"/>`).join(""),r=e.map((o,n)=>[o.headerRow?`<definedName name="_xlnm.Print_Titles" localSheetId="${n}">'${f(o.name).replace(/'/g,"''")}'!$${o.headerRow}:$${o.headerRow}</definedName>`:"",o.autoFilter?`<definedName name="_xlnm._FilterDatabase" localSheetId="${n}" hidden="1">'${f(o.name).replace(/'/g,"''")}'!${o.autoFilter.replace(/([A-Z]+)(\d+)/g,"$$$1$$$2")}</definedName>`:""].join("")).join("");return`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="15000"/></bookViews>
<sheets>${t}</sheets>${r?`<definedNames>${r}</definedNames>`:""}
</workbook>`}var j=(()=>{let e=new Uint32Array(256);for(let t=0;t<256;t++){let r=t;for(let o=0;o<8;o++)r=r&1?3988292384^r>>>1:r>>>1;e[t]=r>>>0}return e})();function H(e){let t=4294967295;for(let r=0;r<e.length;r++)t=j[(t^e[r])&255]^t>>>8;return(t^4294967295)>>>0}function X(e){let t=new TextEncoder,r=new Date,o=r.getHours()<<11|r.getMinutes()<<5|Math.floor(r.getSeconds()/2),n=r.getFullYear()-1980<<9|r.getMonth()+1<<5|r.getDate(),l=[],d=[],p=0;for(let s of e){let g=t.encode(s.name),F=typeof s.data=="string"?t.encode(s.data):s.data,C=H(F),m=new DataView(new ArrayBuffer(30));m.setUint32(0,67324752,!0),m.setUint16(4,20,!0),m.setUint16(6,2048,!0),m.setUint16(8,0,!0),m.setUint16(10,o,!0),m.setUint16(12,n,!0),m.setUint32(14,C,!0),m.setUint32(18,F.length,!0),m.setUint32(22,F.length,!0),m.setUint16(26,g.length,!0),m.setUint16(28,0,!0),l.push(new Uint8Array(m.buffer),g,F);let a=new DataView(new ArrayBuffer(46));a.setUint32(0,33639248,!0),a.setUint16(4,20,!0),a.setUint16(6,20,!0),a.setUint16(8,2048,!0),a.setUint16(10,0,!0),a.setUint16(12,o,!0),a.setUint16(14,n,!0),a.setUint32(16,C,!0),a.setUint32(20,F.length,!0),a.setUint32(24,F.length,!0),a.setUint16(28,g.length,!0),a.setUint16(30,0,!0),a.setUint16(32,0,!0),a.setUint16(34,0,!0),a.setUint16(36,0,!0),a.setUint32(38,0,!0),a.setUint32(42,p,!0),d.push(new Uint8Array(a.buffer),g),p+=30+g.length+F.length}let y=d.reduce((s,g)=>s+g.length,0),h=new DataView(new ArrayBuffer(22));h.setUint32(0,101010256,!0),h.setUint16(8,e.length,!0),h.setUint16(10,e.length,!0),h.setUint32(12,y,!0),h.setUint32(16,p,!0);let i=[...l,...d,new Uint8Array(h.buffer)],u=new Uint8Array(i.reduce((s,g)=>s+g.length,0)),x=0;for(let s of i)u.set(s,x),x+=s.length;return u}function M(e){let t=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${e.map((d,p)=>`<Override PartName="/xl/worksheets/sheet${p+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join(`
`)}
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`,r=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`,o=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${e.map((d,p)=>`<Relationship Id="rId${p+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${p+1}.xml"/>`).join(`
`)}
<Relationship Id="rId${e.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,n=new Date().toISOString().replace(/\.\d+Z$/,"Z"),l=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${f(e[0]?.title||e[0]?.name||"Report")}</dc:title><dc:creator>Dixon MES</dc:creator>
<dcterms:created xsi:type="dcterms:W3CDTF">${n}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${n}</dcterms:modified>
</cp:coreProperties>`;return X([{name:"[Content_Types].xml",data:t},{name:"_rels/.rels",data:r},{name:"docProps/core.xml",data:l},{name:"xl/workbook.xml",data:N(e)},{name:"xl/_rels/workbook.xml.rels",data:o},{name:"xl/styles.xml",data:P},...e.map((d,p)=>({name:`xl/worksheets/sheet${p+1}.xml`,data:L(d)}))])}function q(e,t){let r=new Blob([e],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}),o=URL.createObjectURL(r),n=document.createElement("a");n.href=o,n.download=t,document.body.appendChild(n),n.click(),n.remove(),setTimeout(()=>URL.revokeObjectURL(o),2e3)}export{V as a,$ as b,X as c,M as d,q as e};
