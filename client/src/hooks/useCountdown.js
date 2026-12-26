/**
 * Countdown in whole seconds until a timestamp (used for the 15-minute payment timer
 * and the UPI request timer). Returns 0 when there is no end time or it has passed.
 */
import {useEffect,useState} from 'react'
export default function useCountdown(end){
 const [now,setNow]=useState(Date.now)
 useEffect(()=>{
 if(!end)return
 const timer=setInterval(()=>setNow(Date.now()),500)
 return ()=>clearInterval(timer)
 },[end])
 return end?Math.max(0,Math.ceil((end-now)/1000)):0
}
