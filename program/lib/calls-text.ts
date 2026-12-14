// Telephony writes task names and history notes with a changing tail (a date, a length); the fixed part is translated here.
export function callText(tr:(key:string)=>string,text:string):string{
 const whole=tr(text);if(whole!==text||!text)return whole;
 const length=/^(?:(\d+) мин)?(?: ?(\d+) с)?$/.exec(text);
 if(length)return [length[1]&&length[1]+' '+tr('мин'),length[2]&&length[2]+' '+(tr('сек.')==='сек.'?'с':tr('сек.'))].filter(Boolean).join(' ');
 const visit=/^Записать на визит: (.+) \(договорились по телефону\)$/.exec(text);
 if(visit)return tr('Записать на визит')+': '+visit[1]+' ('+tr('договорились по телефону')+')';
 const cut=text.indexOf(': ');
 if(cut>0){const head=text.slice(0,cut),named=tr(head);if(named!==head)return named+text.slice(cut);}
 return text;
}
