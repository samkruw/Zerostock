export const loggerDuration=30*60*1000;

export function loggerView(timer,now=Date.now()){
  if(timer?.confirmedAt)return {state:'confirmed',text:'Logger-Start bestätigt',progress:1,remaining:0};
  if(!Number.isSafeInteger(timer?.dueAt)||timer.dueAt<=0)return {state:'unavailable',text:'Kein gültiger Logger-Termin',progress:0,remaining:Infinity};
  const seconds=Math.ceil(Math.abs(timer.dueAt-now)/1000);
  const duration=Number.isSafeInteger(timer.createdAt)&&timer.createdAt>0&&timer.createdAt<timer.dueAt?
    timer.dueAt-timer.createdAt:loggerDuration;
  const progress=Math.min(1,Math.max(0,1-(timer.dueAt-now)/duration));
  const mmss=[Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,'0')).join(':');
  if(now===timer.dueAt)return {state:'due',text:'Logger jetzt starten',progress:1,remaining:0};
  if(now>timer.dueAt)return {state:'overdue',text:'Überfällig seit '+mmss+' · Logger jetzt starten',progress:1,remaining:0};
  return {state:'waiting',text:'Logger-Start in '+mmss,progress,remaining:timer.dueAt-now};
}

export function loggerSummary(timers,now=Date.now()){
  const relevant=timers.map(timer=>({timer,status:loggerView(timer,now)}))
    .filter(entry=>!['unavailable','confirmed'].includes(entry.status.state))
    .sort((a,b)=>a.timer.dueAt-b.timer.dueAt);
  const overdue=relevant.filter(entry=>entry.status.remaining===0).length;
  return {count:relevant.length,overdue,next:relevant[0]||null};
}
