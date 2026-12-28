import mysql from 'mysql2/promise';
const name='uts_ntn_test_30cb9f9e163c';
const db=await mysql.createConnection({host:process.env.AUTH_TEST_MYSQL_HOST||'localhost',port:Number(process.env.AUTH_TEST_MYSQL_PORT||3306),user:process.env.AUTH_TEST_MYSQL_USER||'root',password:process.env.AUTH_TEST_MYSQL_PASSWORD||''});
try{
 const [users]=await db.query('SELECT name,email FROM `'+name+'`.uts_users');
 if(users.length!==1||users[0].name!=='Synthetic NTN Admin'||users[0].email!=='ntn@example.test')throw Error('Unexpected isolated database owner');
 const [rows]=await db.query('SELECT kind,data FROM `'+name+'`.uts_business_records');
 if(rows.length!==2||rows.some(r=>r.kind!=='customers'||!JSON.parse(r.data).name.startsWith('Synthetic ')))throw Error('Unexpected test content');
 await db.query('DROP DATABASE `'+name+'`');console.log('Removed only verified interrupted synthetic NTN test database');
}finally{await db.end();}
