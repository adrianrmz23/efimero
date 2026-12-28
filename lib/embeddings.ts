import { ciRequest } from "@/lib/cheaperInference";
export const embeddingModel="text-embedding-3-small";

export async function createEmbeddings(input:string[]){
  if(!input.length)return [] as number[][];
  const response=await ciRequest("/embeddings", { model: embeddingModel, input });
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data?.error?.message||"No fue posible generar embeddings.");
  return (data.data||[]).sort((a:any,b:any)=>a.index-b.index).map((x:any)=>x.embedding as number[]);
}

export function vectorLiteral(values:number[]){return `[${values.join(",")}]`;}
