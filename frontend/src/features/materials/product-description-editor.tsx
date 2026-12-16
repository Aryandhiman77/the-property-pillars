"use client";
import {useEffect,useRef,useState} from 'react';
import type {ClassicEditor} from 'ckeditor5';
import 'ckeditor5/ckeditor5.css';
import {MaterialTextarea} from '@/components/ui/material-fields';
import styles from './product-description-editor.module.css';

export function productDescriptionText(html:string){
  return html.replace(/<\/(?:p|h[1-6]|li|blockquote)>|<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&nbsp;|&#160;/g,' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").trim();
}
export function productDescriptionHtml(text:string){
  return text.split(/\n\s*\n/).map(p=>'<p>'+p.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br>')+'</p>').join('');
}
export function ProductDescriptionEditor({value,onChange,readOnly=false,invalid=false,describedBy}:{value:string;onChange:(html:string)=>void;readOnly?:boolean;invalid?:boolean;describedBy?:string}){
  const host=useRef<HTMLDivElement>(null),editor=useRef<ClassicEditor|undefined>(undefined),change=useRef(onChange),latest=useRef(value),locked=useRef(readOnly);
  change.current=onChange;latest.current=value;locked.current=readOnly;
  const [failed,setFailed]=useState(false),[loading,setLoading]=useState(true);
  useEffect(()=>{
    const element=host.current;if(!element)return;let cancelled=false,instance:ClassicEditor|undefined;
    const source=document.createElement('div');element.appendChild(source);
    void import('ckeditor5').then(async({ClassicEditor,Essentials,Paragraph,Heading,Bold,Italic,Underline,Link,List,BlockQuote})=>{
      if(cancelled)return;
      instance=await ClassicEditor.create({attachTo:source,initialData:latest.current,licenseKey:process.env.NEXT_PUBLIC_CKEDITOR_LICENSE_KEY||'GPL',
        // Floating controls must remain inside the modal and inherit its light/dark theme.
        ui:{overlayContainer:element},
        plugins:[Essentials,Paragraph,Heading,Bold,Italic,Underline,Link,List,BlockQuote],
        toolbar:{items:['heading','|','bold','italic','underline','link','bulletedList','numberedList','blockQuote','|','undo','redo'],shouldNotGroupWhenFull:true},
        placeholder:'Describe the product, its features, applications and care instructions.',
      });
      if(cancelled){await instance.destroy();return;}
      editor.current=instance;
      instance.editing.view.change(writer=>writer.setAttribute('aria-label','Product description',instance!.editing.view.document.getRoot()!));
      if(locked.current)instance.enableReadOnlyMode('product-form');
      instance.model.document.on('change:data',()=>change.current(instance!.getData()));setLoading(false);
    }).catch(()=>{if(!cancelled){setFailed(true);setLoading(false);}});
    return()=>{cancelled=true;editor.current=undefined;void instance?.destroy();source.remove();};
  },[]);
  useEffect(()=>{if(editor.current&&editor.current.getData()!==value)editor.current.setData(value);},[value]);
  useEffect(()=>{const instance=editor.current;if(instance){if(readOnly)instance.enableReadOnlyMode('product-form');else instance.disableReadOnlyMode('product-form');}},[readOnly]);
  useEffect(()=>{const instance=editor.current;if(instance)instance.editing.view.change(writer=>{const root=instance.editing.view.document.getRoot();if(root){writer.setAttribute('aria-invalid',String(invalid),root);if(describedBy)writer.setAttribute('aria-describedby',describedBy,root);else writer.removeAttribute('aria-describedby',root);}});},[invalid,describedBy]);
  return <div className={styles.editor} data-invalid={invalid||undefined} aria-describedby={describedBy}>
    {loading&&<small role="status">Loading product editor…</small>}<div ref={host}/>
    {failed&&<><p role="status">The editor could not load. You can still edit the product description below.</p><MaterialTextarea aria-label="Product description" value={productDescriptionText(value)} readOnly={readOnly} rows={5} onChange={event=>onChange(productDescriptionHtml(event.target.value))}/></>}
  </div>;
}
