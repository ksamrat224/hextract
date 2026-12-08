import { useCallback, useEffect, useRef, useState } from "react";
import { RECORDS_KEY, addRecord, decodeRecords, emptyRecords, recordFromRun, mergeRecords, type RecordBook } from "./extraction-records";
import type { ExtractionRun } from "./extraction-rules";
import type { RunMode } from "./extraction-challenge";

export function useExtractionRecords(run: ExtractionRun | null) {
  const [book,setBook]=useState<RecordBook>(emptyRecords);
  const ref=useRef<RecordBook>(emptyRecords());
  const [loaded,setLoaded]=useState(false);
  const [persistent,setPersistent]=useState(true);
  const seen=useRef(new Set<string>());
  const commit=useCallback((next:RecordBook)=>{
    ref.current=next;setBook(next);
    try {localStorage.setItem(RECORDS_KEY,JSON.stringify(next));}
    catch {setPersistent(false);}
  },[]);
  const latest=useCallback(()=>{
    try {
      const disk=decodeRecords(localStorage.getItem(RECORDS_KEY));
      return mergeRecords(disk,ref.current);
    } catch {setPersistent(false);return ref.current;}
  },[]);
  const recordRun=useCallback((finished:ExtractionRun)=>{
    const record=recordFromRun(finished);
    if(!record || seen.current.has(record.runId)) return;
    seen.current.add(record.runId);
    commit(addRecord(latest(),record).book);
  },[commit,latest]);
  useEffect(()=>{
    const id=setTimeout(()=>{
      try {ref.current=decodeRecords(localStorage.getItem(RECORDS_KEY));setBook(ref.current);}
      catch {setPersistent(false);}
      setLoaded(true);
    },0);
    const change=(event:StorageEvent)=>{
      if(event.key===RECORDS_KEY) {const next=decodeRecords(event.newValue);ref.current=next;setBook(next);}
    };
    window.addEventListener("storage",change);
    return ()=>{clearTimeout(id);window.removeEventListener("storage",change);};
  },[]);
  useEffect(()=>{
    if(!loaded || !run) return;
    const record=recordFromRun(run);
    if(!record || seen.current.has(record.runId)) return;
    const id=setTimeout(()=>{
      recordRun(run);
    },0);
    return ()=>clearTimeout(id);
  },[loaded,run,recordRun]);
  const chooseMode=useCallback((mode:RunMode)=>commit({...latest(),selectedMode:mode}),[commit,latest]);
  return {book,loaded,persistent,chooseMode,recordRun};
}
