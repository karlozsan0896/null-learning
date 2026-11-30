export const catalog = {
  name:'workforce v1',
  description:'Синтетическая база сотрудников, отделов и рабочих смен. Это исходная копия: перед каждым запуском она восстанавливается.',
  tables:[
    {name:'departments',description:'Отделы организации, включая отдел без сотрудников.',columns:[
      {name:'id',type:'INTEGER',description:'Уникальный идентификатор отдела.',key:'PK'},
      {name:'name',type:'TEXT',description:'Название отдела.',key:''}
    ]},
    {name:'employees',description:'Сотрудники: действующие и уволенные; возможны неизвестная зарплата и отсутствие отдела.',columns:[
      {name:'id',type:'INTEGER',description:'Уникальный идентификатор сотрудника.',key:'PK'},
      {name:'name',type:'TEXT',description:'Имя сотрудника.',key:''},
      {name:'department_id',type:'INTEGER',description:'Отдел сотрудника. NULL — отдел не указан.',key:'FK → departments.id'},
      {name:'salary',type:'REAL',description:'Зарплата в условных денежных единицах. NULL — неизвестна.',key:''},
      {name:'active',type:'INTEGER',description:'1 — действующий, 0 — уволенный сотрудник.',key:''}
    ]},
    {name:'shifts',description:'Рабочие смены. Сотрудник может иметь несколько смен или ни одной; есть ночные и нулевой длительности.',columns:[
      {name:'id',type:'INTEGER',description:'Уникальный идентификатор смены.',key:'PK'},
      {name:'employee_id',type:'INTEGER',description:'Сотрудник, которому принадлежит смена.',key:'FK → employees.id'},
      {name:'started_at',type:'TEXT',description:'Начало смены: YYYY-MM-DD HH:MM:SS, без часового пояса.',key:''},
      {name:'ended_at',type:'TEXT',description:'Конец смены; дата может быть следующей.',key:''},
      {name:'tasks',type:'INTEGER',description:'Число выполненных задач за смену.',key:''}
    ]}
  ],
  relations:[
    'departments.id → employees.department_id: один отдел — много сотрудников; у сотрудника может не быть отдела.',
    'employees.id → shifts.employee_id: один сотрудник — много смен; у сотрудника может не быть смен.'
  ]
};
export function datasetCatalog(version=1){if(version!==1&&version!==2)throw new Error('Неизвестная версия workforce.');return {...catalog,name:`workforce v${version}`,description:catalog.description+(version===2?' Версия 2 добавляет синтетические крайние случаи: нулевая/отрицательная сумма, пустое имя и крайние пробелы.':'')};}
