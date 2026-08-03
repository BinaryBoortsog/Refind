export async function scheduleReminder(at:string,title:string){
  const Constants=(await import('expo-constants')).default;
  if(Constants.appOwnership==='expo') return false;
  const Notifications=await import('expo-notifications');
  const p=await Notifications.requestPermissionsAsync();
  if(!p.granted)return false;
  await Notifications.scheduleNotificationAsync({content:{title:'ReFind reminder',body:title},trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:new Date(at)}});
  return true;
}
