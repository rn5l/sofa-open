const channel = 'urn:x-cast:us.ludewig.sofaopen.game';
const legacyChannel = 'urn:x-cast:com.swingclub.game';
const channels = [channel, legacyChannel];
const clubs = {driver:'Driver', iron:'Eisen', wedge:'Wedge', putter:'Putter'};
function readSnapshot(data) {
  try {
    const s = typeof data === 'string' ? JSON.parse(data) : data;
    if (s?.version !== 1 || !Number.isSafeInteger(s.revision) || s.revision < 0) return null;
    if (s.hint !== undefined && (typeof s.hint !== 'string' || s.hint.length > 240)) return null;
    if (s.livePower != null && (!Number.isFinite(s.livePower) || s.livePower < 0 || s.livePower > 1)) return null;
    const h = s.shot;
    if (h === null) return s;
    const within = (n, low, high) => Number.isFinite(n) && n >= low && n <= high;
    return h && Object.prototype.hasOwnProperty.call(clubs,h.club) && within(h.power,0,1) && within(h.sideSpin,-1,1) && within(h.deviationDeg,-180,180) ? s : null;
  } catch { return null; }
}
function draw(shot, hint = '', livePower = null) {
  const live = livePower !== null;
  if (live) shot = null;
  const ctx = document.querySelector('canvas').getContext('2d');
  ctx.clearRect(0,0,640,720);
  ctx.strokeStyle='#98b49b'; ctx.lineWidth=2; ctx.setLineDash([10,12]);
  ctx.beginPath(); ctx.moveTo(320,670); ctx.lineTo(320,45); ctx.stroke(); ctx.setLineDash([]);
  const put = (id,text) => {document.getElementById(id).textContent=text;};
  put('hint', hint);
  put('club', live ? 'Ausholreserve' : shot ? clubs[shot.club] : 'Probeschwung');
  const power = livePower ?? shot?.power;
  document.getElementById('meter').value = power ?? 0;
  put('power',power != null ? Math.round(100*power)+' %' : '–');
  const side = n => n < 0 ? 'links' : 'rechts';
  put('direction',shot ? (Math.abs(shot.deviationDeg)<0.5 ? 'Start geradeaus' : 'Start '+Math.abs(shot.deviationDeg).toFixed(0)+'° '+side(shot.deviationDeg)) : (hint ? '' : 'Bereit für den ersten Schlag'));
  put('spin',shot ? (Math.abs(shot.sideSpin)<0.005 ? 'Spin neutral' : 'Spin '+ Math.round(Math.abs(shot.sideSpin)*100)+' % '+side(shot.sideSpin)) : '');
  if (!shot) return;
  ctx.save(); ctx.translate(320,670); ctx.rotate(shot.deviationDeg*Math.PI/180);
  const length=65+390*shot.power, endX=shot.sideSpin*length*0.32;
  ctx.strokeStyle='#dcf18c';ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(0,0);
  ctx.quadraticCurveTo(0,-length*.55,endX,-length);ctx.stroke();
  ctx.fillStyle='white';ctx.beginPath();ctx.arc(endX,-length,10,0,2*Math.PI);ctx.fill();ctx.restore();
}
if (typeof module !== 'undefined') module.exports = {channel,legacyChannel,channels,readSnapshot,draw};
