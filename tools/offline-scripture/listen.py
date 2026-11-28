import json,queue,sys,time,math,array
import sounddevice as sd
from vosk import Model,KaldiRecognizer,SetLogLevel
if len(sys.argv)==2 and sys.argv[1]=='--devices':
 hosts=sd.query_hostapis()
 print(json.dumps([{'id':i,'name':d['name']+' ('+hosts[d['hostapi']]['name']+')'} for i,d in enumerate(sd.query_devices()) if d['max_input_channels']>0]),flush=True);raise SystemExit
if len(sys.argv) not in (2,3):raise SystemExit('Usage: python listen.py MODEL_DIRECTORY [DEVICE_ID]')
SetLogLevel(-1);model=Model(sys.argv[1]);audio=queue.Queue(maxsize=24);selected=int(sys.argv[2]) if len(sys.argv)==3 else None
device=sd.query_devices(selected,'input');rate=int(device['default_samplerate']);recognizer=KaldiRecognizer(model,rate)
def capture(indata,frames,time_info,status):
 if status: print(str(status),file=sys.stderr,flush=True)
 try:audio.put_nowait(bytes(indata))
 except queue.Full:pass
with sd.RawInputStream(device=selected,samplerate=rate,blocksize=4000,dtype='int16',channels=1,callback=capture):
 print(json.dumps({'ready':device['name']}),flush=True);last=0;partial=''
 while True:
  chunk=audio.get();samples=array.array('h');samples.frombytes(chunk);level=math.sqrt(sum(x*x for x in samples)/max(len(samples),1))/32768
  if recognizer.AcceptWaveform(chunk):
   result=json.loads(recognizer.Result()).get('text','');partial=''
   if result:print(json.dumps({'text':result}),flush=True)
  else:partial=json.loads(recognizer.PartialResult()).get('partial','')
  if time.monotonic()-last>=0.4:
   print(json.dumps({'level':round(level,4),'partial':partial}),flush=True);last=time.monotonic()
