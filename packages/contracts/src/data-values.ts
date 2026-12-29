/** Accept stored numbers/decimal text, never booleans, blanks, objects or non-finite values. */
export function finiteValue(value:unknown):number|undefined {
  if(typeof value!=="number"&&(typeof value!=="string"||!value.trim()||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(value.trim())))return undefined;
  const number=Number(value);return Number.isFinite(number)?number:undefined;
}
export function isCalendarDate(value:unknown):value is string {
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+"T00:00:00.000Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
