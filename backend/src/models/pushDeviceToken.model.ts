import mongoose, { Schema, Document } from "mongoose";

export interface IPushDeviceToken extends Document {
  userId: string; token: string; platform: "ios"|"android"; projectId: string;
  installationId?: string; status: "active"|"invalid"|"revoked"; lastSeenAt: Date;
  createdAt: Date; updatedAt: Date;
}
const PushDeviceTokenSchema=new Schema<IPushDeviceToken>({
  userId:{type:String,required:true,index:true},
  token:{type:String,required:true,unique:true,index:true},
  platform:{type:String,enum:["ios","android"],required:true},
  projectId:{type:String,required:true},
  installationId:{type:String,trim:true,maxlength:160},
  status:{type:String,enum:["active","invalid","revoked"],default:"active",index:true},
  lastSeenAt:{type:Date,default:Date.now},
},{timestamps:true,collection:"push_device_tokens"});
PushDeviceTokenSchema.index({userId:1,status:1,lastSeenAt:-1});
export const PushDeviceToken=mongoose.models.PushDeviceToken||mongoose.model<IPushDeviceToken>("PushDeviceToken",PushDeviceTokenSchema);
