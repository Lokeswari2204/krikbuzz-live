const B=['0-5','6-10','11+'];
export const BUCKETS=B;
export const bucketOf=r=>r<=5?B[0]:r<=10?B[1]:B[2];
export const points=(pick,runs)=>{const d=Math.abs(B.indexOf(pick)-B.indexOf(bucketOf(runs)));return d===0?10:d===1?3:0;};
