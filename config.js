const CONFIG = {
  sheetsUrl: 'https://script.google.com/macros/s/AKfycbxoEZJm5cxGJmwiyURXrpOOu1QbUSJT4mSaGtYbvvmUqa1SDiNvljJKtvECeVnwx3p9/exec',          // URL /exec de Apps Script. Vacío = modo demo
  playersCsv: 'players.csv', // si no existe, se leen del Sheet
  currency: 'M€',
  benchSize: 7,
  formations: ['4-3-3','4-4-2','3-5-2','3-4-3','5-3-2','4-5-1'],
  // Posición del Sheet -> línea del campo
  lines: {
    POR:['POR','GK'],
    DEF:['DFC','LD','LI','CAD','CAI','CB','RB','LB','RWB','LWB','DEF'],
    MED:['MCD','MC','MCO','MD','MI','CDM','CM','CAM','RM','LM','MED'],
    DEL:['ED','EI','DC','SD','RW','LW','ST','CF','DEL']
  },
  demoManagers: [{name:'Ana',budget:700,group:''},{name:'Luis',budget:700,group:''}]
};
// Futbolistas ficticios, solo para el modo demo
CONFIG.demoPlayers = Array.from({length:300},(_,i)=>({
  id:i+1, name:'Jugador '+(i+1), team:['ATL','NOR','SUR','EST','OES'][i%5],
  position:['POR','DFC','LD','LI','MCD','MC','MCO','ED','EI','DC'][i%10],
  cost:5+(i*37)%90, rating:65+(i*37)%90/3|0
}));
