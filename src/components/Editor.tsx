import { useEffect, useRef } from 'react';
import { EditorView, basicSetup } from 'codemirror';
import {python} from '@codemirror/lang-python';
import { sql, SQLite } from '@codemirror/lang-sql';
import { oneDark } from '@codemirror/theme-one-dark';
import { Compartment, EditorState } from '@codemirror/state';
export function Editor({value,onChange,readOnly=false,language='sql'}:{value:string;onChange:(value:string)=>void;readOnly?:boolean;language?:'sql'|'python'}) {
  const host=useRef<HTMLDivElement>(null);
  const view=useRef<EditorView | null>(null);
  const syncing=useRef(false);
  const change=useRef(onChange); change.current=onChange;
  const editable=useRef(new Compartment());
  useEffect(()=>{
    view.current=new EditorView({parent:host.current!,doc:value,extensions:[basicSetup,language==='python'?python():sql({dialect:SQLite}),oneDark,
      editable.current.of(EditorView.editable.of(!readOnly)),
      EditorState.transactionFilter.of(transaction=>new TextEncoder().encode(transaction.newDoc.toString()).length<=50000?transaction:[]),
      EditorView.contentAttributes.of({'aria-label':language==='python'?'Python-код':'SQL-код','spellcheck':'false'}),
      EditorView.updateListener.of(update=>{if(update.docChanged&&!syncing.current) change.current(update.state.doc.toString());})]});
    return ()=>{view.current?.destroy();view.current=null;};
  },[]);
  useEffect(()=>{view.current?.dispatch({effects:editable.current.reconfigure(EditorView.editable.of(!readOnly))});},[readOnly]);
  useEffect(()=>{const editor=view.current;if(editor && editor.state.doc.toString()!==value){syncing.current=true;try{editor.dispatch({changes:{from:0,to:editor.state.doc.length,insert:value}});}finally{syncing.current=false;}}},[value]);
  return <div className="editor" ref={host}/>;
}
