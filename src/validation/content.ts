import type { Assignment } from '../../content/types';
import { guides } from '../../content/sql/guides';
export function validateContent(items: Assignment[]): void {
  const ids = new Set<string>();
  for (const a of items) {
    if (!/^sql-\d{3}$/.test(a.id) || ids.has(a.id)) throw new Error(`Некорректный или повторный id: ${a.id}`);
    ids.add(a.id);
    const guide=guides[a.id];
    if(!guide||!guide.overview||!guide.template||!guide.writingOrder||!guide.processingOrder||guide.commands.length<3||guide.steps.length<3||guide.mistakes.length<3||guide.recap.length<3)throw new Error(`Не хватает учебного объяснения: ${a.id}`);
    if (a.version < 1 || a.language !== 'sql' || a.dialect !== 'sqlite' || a.dataset.id !== 'workforce' || ![1,2].includes(a.dataset.version) ||
      ![1,2,3].includes(a.difficulty) || !['practice','repair','independent','control'].includes(a.kind) ||
      ![a.title,a.description,a.topic,a.theory,a.example,a.solution,a.explanation].every(x => typeof x === 'string' && x.length > 0) ||
      typeof a.starter !== 'string' || a.hints.length !== 4 || a.hints.some(x=>!x) || !Array.isArray(a.reviewTopics) ||
      !['result','state'].includes(a.validation.mode) || typeof a.validation.ordered !== 'boolean' ||
      !Number.isFinite(a.validation.tolerance) || a.validation.tolerance < 0 ||
      (a.validation.mode === 'state' && !a.validation.stateQueries?.length)) throw new Error(`Неполное задание: ${a.id}`);
  }
  for (const a of items) if (a.prerequisites.some(id => !ids.has(id) || id === a.id)) throw new Error(`Неизвестная предпосылка: ${a.id}`);
  const visited=new Set<string>(),active=new Set<string>();
  function visit(id:string){if(active.has(id))throw new Error(`Цикл предпосылок: ${id}`);if(visited.has(id))return;active.add(id);items.find(a=>a.id===id)!.prerequisites.forEach(visit);active.delete(id);visited.add(id);}
  items.forEach(a=>visit(a.id));
}
