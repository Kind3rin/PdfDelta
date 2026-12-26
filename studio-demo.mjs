// The page is ordinary PDF content. Its four controls go through the same
// history, placement and export code as user-created fields.
const fields = [
  ['Nome e cognome','text',44,298,506,38,true],
  ['Email','text',44,390,506,38,true],
  ['Sessione','dropdown',44,482,306,38,false,'Mattina\nPomeriggio\nGiornata intera'],
  ['Ricevi il programma','checkbox',44,560,24,24,false],
];
export const exampleFields = () => fields.map(([name,fieldType,x,y,w,h,required,choices=''],i) => ({
  kind:'field', id:'example-'+i, rotation:0, fieldType, name, x,y,w,h,required,choices,value:'',
}));

export async function createFormDemo() {
  const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
  const doc = await PDFDocument.create();
  doc.setTitle('Laboratorio Forma | Scheda di iscrizione');
  doc.setAuthor('PdfDelta');
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(.12,.12,.16), gray = rgb(.33,.33,.38), red = rgb(.84,.19,.12), pink = rgb(1,.91,.88);
  const page = doc.addPage([595,842]);
  const write = (value,x,top,size,font=normal,color=ink) => page.drawText(value,{x,y:842-top,size,font,color});
  const rect = (x,y,width,height,color) => page.drawRectangle({x,y:842-y-height,width,height,color});
  write('STUDIO  /  DELTA',44,56,16,bold,red);
  write('LABORATORIO    /    FORMA',403,56,11,bold);
  rect(44,78,506,1,rgb(.8,.8,.82));
  rect(44,103,506,127,pink);
  write('Scheda di iscrizione',62,157,31,bold);
  write('Tipografia e stampa',63,188,18,bold,red);
  write('Venezia  /  Officina 12',63,210,14);
  for (let i=0;i<5;i++) {
    const radius=49-i*9;
    page.drawCircle({ x:485,y:842-164,size:radius,color:i===4?ink:i%2?pink:red });
    rect(485-radius,164,radius*2,66,i===4?ink:i%2?pink:red);
  }
  write('Nome e cognome *',44,285,16,bold);
  write('Email *',44,377,16,bold);
  write('Sessione',44,469,16,bold);
  write('Desidero ricevere il programma via email.',80,578,16);
  write('* Campi obbligatori',44,627,14,normal,gray);
  rect(44,681,506,74,rgb(.96,.96,.94));
  write('Documento di esempio',59,710,15,bold);
  write('Il modulo non invia dati. Scaricalo per conservare le risposte.',59,736,14);
  write('FORMA    /    LAB',44,803,11,bold);
  write('01    /    01',503,803,11,bold);
  return new File([await doc.save()],'Iscrizione-Forma.pdf',{type:'application/pdf'});
}
