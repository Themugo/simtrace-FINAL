import mongoose,{Schema,Document} from "mongoose";
export interface IPushTicket extends Document {
  ticketId:string;token:string;userId:string;notificationId:string;status:"accepted"|"provider_accepted"|"failed"|"expired";
  attempts:number;nextCheckAt?:Date|null;lastCheckedAt?:Date|null;lastError?:string|null;createdAt:Date;updatedAt:Date;
}
const schema=new Schema<IPushTicket>({
  ticketId:{type:String,required:true,unique:true,index:true},token:{type:String,required:true},
  userId:{type:String,required:true,index:true},notificationId:{type:String,required:true,index:true},
  status:{type:String,enum:["accepted","provider_accepted","failed","expired"],default:"accepted",index:true},
  attempts:{type:Number,default:0},nextCheckAt:{type:Date,default:Date.now,index:true},
  lastCheckedAt:Date,lastError:{type:String,default:null},
},{timestamps:true,collection:"push_tickets"});
schema.index({status:1,nextCheckAt:1});
export const PushTicket=mongoose.models.PushTicket||mongoose.model<IPushTicket>("PushTicket",schema);
