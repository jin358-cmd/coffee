// Deterministic script variants only; no fuzzy/phonetic matching or invented menu data.
const simplified='帮请开启点鸡饮绍页类单车购这来两个份饭汤锅热与爱柠檬烧卤猪鸭鱼虾盐备谢吗换进给';
const traditional='幫請開啟點雞飲紹頁類單車購這來兩個份飯湯鍋熱與愛檸檬燒滷豬鴨魚蝦鹽備謝嗎換進給';
const variants=Object.fromEntries([...simplified].map((c,i)=>[c,[...traditional][i]]));
export const speechKey=value=>String(value||'').replace(/[帮请开启点鸡饮绍页类单车购这来两个份饭汤锅热与爱柠檬烧卤猪鸭鱼虾盐备谢吗换进给]/g,c=>variants[c]);
