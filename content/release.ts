import pkg from '../package.json' with {type:'json'};
import {assignments} from './sql/assignments';
const {version}=pkg;
export const currentRelease={app:'NULL' as const,version,formats:{workspace:1,backup:2,indexedDB:3,runner:1},assignments:Object.fromEntries(assignments.map(a=>[a.id,a.version]))};
export interface ReleaseManifest {app:string;version:string;build:string;formats:typeof currentRelease.formats;assignments:Record<string,number>;cli:{name:string;sha256:string;size:number}[]}
export function releaseCompatibility(remote:ReleaseManifest){
 if(remote.app!=='NULL'||!/^\d+\.\d+\.\d+$/.test(remote.version)||!remote.formats||!remote.assignments)throw new Error('Неизвестный формат сведений об обновлении.');
 const formats=Object.entries(currentRelease.formats).every(([k,v])=>remote.formats[k as keyof typeof remote.formats]===v);
 const unknown=Object.entries(remote.assignments).filter(([id,version])=>currentRelease.assignments[id]!==version).length;
 const missing=Object.entries(currentRelease.assignments).filter(([id,version])=>remote.assignments[id]!==version).length;
 return {formats,unknown,missing,message:!formats?'Новая версия использует другой формат данных. Сохраните внешний backup и обновите все клиенты.':missing?'Выпуск не поддерживает часть известных заданий. Автоматический откат заблокирован; данные сохранены.':unknown?`Старый клиент не поддерживает ${unknown} новых или изменённых заданий. Обновите PWA на всех устройствах и CLI до начала новых заданий.`:'Форматы данных совместимы.'};
}
