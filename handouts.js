/* قائمة الملازم / Handouts list / لیستی مەلزەمەکان

   1) رابط لوحة المشرف (Google Apps Script) — الصقه بين العلامتين ' ':
      من بعدها تظهر "دخول المشرف" داخل ⚙️ الإعدادات، وتضيف الملازم من الموقع مباشرة.
*/
var ADMIN_URL='https://script.google.com/macros/s/AKfycbwLZLFtKIWSpEpaVcRUEsaJ61YmVL8u7OgYktFvJfDk-fRJt-DTNybkr-goA5QQVj79/exec';

/* 2) (اختياري) رابط جدول منشور CSV بدل الاعتماد على لوحة المشرف للقراءة */
var SHEET_URL='';

/* 3) (اختياري) ملازم يدوية. مفاتيح المواد: math phys chem eng arab kurd bio
   مثال (احذف // لتفعيله):
*/
var HANDOUTS=[
  // {sub:'eng', t:'ملزمة القواعد الأساسية', p:3, drive:'FILE_ID'},
  // {sub:'math', t:{ar:'ملزمة التفاضل', ckb:'مەلزەمەی دیفرانسیال', en:'Differentiation'}, p:42, file:'pdfs/math-diff.pdf'},
];
var GRADES_ON=true;
