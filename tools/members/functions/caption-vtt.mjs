// Convert timed YouTube WebVTT captions to bounded, plain-text transcript cues.
const clock = value => {
  const match = /^(?:(\d+):)?(\d{2}):(\d{2})[.,](\d{3})$/.exec(value);
  if (!match) return null;
  const hours=Number(match[1]||0), minutes=Number(match[2]), seconds=Number(match[3]);
  return minutes<60 && seconds<60 ? hours*3600+minutes*60+seconds+Number(match[4])/1000 : null;
};
export function parseClipTranscript(vtt) {
  if (typeof vtt !== 'string' || vtt.length > 16_000_000 || !/^\uFEFF?WEBVTT(?:[ \t].*)?(?:\r?\n|$)/.test(vtt)) throw Error('A valid WebVTT transcript is required.');
  const lines=vtt.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n'), cues=[];
  for(let i=1;i<lines.length;i++){
    const timing=lines[i].match(/^\s*((?:\d+:)?\d{2}:\d{2}[.,]\d{3})\s+-->\s+((?:\d+:)?\d{2}:\d{2}[.,]\d{3})(?:\s+.*)?$/);
    if(!timing)continue;
    const start=clock(timing[1]),end=clock(timing[2]),text=[];
    while(i+1<lines.length&&lines[i+1].trim())text.push(lines[++i]);
    const plain=text.join(' ').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&nbsp;/g,' ').replace(/\s+/g,' ').trim();
    if(start===null||end===null||end<=start||!plain)continue;
    const last=cues.at(-1);if(last&&last.text===plain&&start<=last.end){last.end=Math.max(last.end,end);continue;}
    cues.push({start,end,text:plain});
  }
  if(!cues.length)throw Error('No timestamped captions were found.');
  return cues;
}
