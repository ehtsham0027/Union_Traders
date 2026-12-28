import mysql from 'mysql2/promise';
const db=await mysql.createConnection({host:process.env.AUTH_TEST_MYSQL_HOST||'localhost',port:Number(process.env.AUTH_TEST_MYSQL_PORT||3306),user:process.env.AUTH_TEST_MYSQL_USER||'root',password:process.env.AUTH_TEST_MYSQL_PASSWORD||''});
try{const [rows]=await db.query("SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME LIKE 'uts_ntn_test_%'");console.log(JSON.stringify(rows));}finally{await db.end();}
