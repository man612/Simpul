// Generic estimated maximum physical dimension, meters. Not vendor-specific CAD.
export const equipmentMeters={bullet:.17,turret:.13,server:.483,monitor:.52,modem:.22,power:.12,dome:.13,ptz:.28,recorder:.38,switch:.442,patch:.483,router:.25,ap:.18,outlet:.086,fiber:.11,phone:.23,pabx:.45,nurse:.12,pull:.22,lamp:.16,station:.28,firepanel:.45,smoke:.11,heat:.11,callpoint:.09,sounder:.13,module:.14,reader:.14,lock:.25,exit:.09,sensor:.08,amp:.44,speaker:.22,mic:.23,gps:.10,pc:.55,laptop:.35,printer:.43,ups:.45,other:.16};
export function physicalMeters(device,key){const n=Number(device.physicalSizeM);return Number.isFinite(n)&&n>=.01&&n<=5?n:equipmentMeters[key]||.16}
export function estimatedMount(d){const n=Number(d.height);return d.height!==''&&d.height!=null&&Number.isFinite(n)&&n>=0&&n<=100?n:1.2}

