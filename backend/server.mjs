import 'dotenv/config';
import express from 'express';
const app=express();const port=Number(process.env.PORT||8787);app.get('/health',(_,res)=>res.status(410).json({ok:false,service:'refind-analysis-legacy',message:'Use the authenticated Supabase analyze function.'}));app.post('/analyze',(_,res)=>res.status(410).json({error:'This legacy endpoint is disabled. Use the authenticated Supabase analyze function.'}));app.listen(port,()=>console.log(`Legacy ReFind backend disabled on ${port}`));
