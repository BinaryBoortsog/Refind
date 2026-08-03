export async function redirectSystemPath({path}:{path:string;initial:boolean}){try{const url=new URL(path);return url.hostname==='expo-sharing'?'/handle-share':path}catch{return '/'}}
