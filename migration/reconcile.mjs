import mongoose from "mongoose";
import pg from "pg";
const {Pool}=pg;
const mongoUri=process.env.MONGO_URI; const postgresUrl=process.env.POSTGRES_URL||process.env.DATABASE_URL;
if(!mongoUri)throw new Error("MONGO_URI is required for source reconciliation");if(!postgresUrl)throw new Error("POSTGRES_URL or DATABASE_URL is required for target reconciliation");
const pool=new Pool({connectionString:postgresUrl,max:5});await mongoose.connect(mongoUri,{serverSelectionTimeoutMS:10000});const db=mongoose.connection;
const pairs=[
 ["organizations","organizations"],["users","users"],["entities","intelligence_entities"],["relationships","entity_relationships"],["intelligenceevents","intelligence_events"],["riskassessments","risk_assessments"],["intelligencealerts","alerts"],["aireviews","alert_reviews"],["recommendations","recommendations"],["anomalies","anomalies"],["aimodellogs","ai_model_logs"],["telecomcompanies","telecom_operators"],["simcards","sims"],["devices","devices"],["networkactivities","telecom_records"],["celltowerobservations","locations"],["satellitepings","locations"]
];
const report={checked:[],mismatches:[],timestamp:new Date().toISOString()};
for(const [mongoCollection,pgTable] of pairs){const source=await db.collection(mongoCollection).countDocuments();const target=(await pool.query(`select count(*)::int as count from ${pgTable}`)).rows[0].count;const row={mongoCollection,pgTable,sourceCount:source,targetCount:Number(target),countMatch:source===Number(target)};report.checked.push(row);if(!row.countMatch)report.mismatches.push(row);}
const fk=await pool.query(`select count(*)::int as broken from entity_relationships r left join intelligence_entities s on s.id=r.source_entity_id left join intelligence_entities t on t.id=r.target_entity_id where s.id is null or t.id is null`);report.foreignKeyIntegrity={brokenRelationships:Number(fk.rows[0].broken),pass:Number(fk.rows[0].broken)===0};
console.log(JSON.stringify(report,null,2));await mongoose.disconnect();await pool.end();if(report.mismatches.length||!report.foreignKeyIntegrity.pass)process.exit(2);
