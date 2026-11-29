export interface Assignment {
  id: string; version: number; title: string; description: string; language: 'sql'; dialect: 'sqlite';
  topic: string; difficulty: 1 | 2 | 3; prerequisites: string[];
  dataset: { id: string; version: number }; kind: 'practice' | 'repair' | 'independent' | 'control';
  theory: string; example: string; starter: string;
  validation: { mode: 'result' | 'state'; ordered: boolean; tolerance: number; stateQueries?: string[] };
  hints: string[]; solution: string; explanation: string; reviewTopics: string[];
}
