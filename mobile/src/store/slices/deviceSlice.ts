import { createSlice, createAsyncThunk, PayloadAction } from "@reduxjs/toolkit";
import { deviceService, Device, DeviceLocation, AddDeviceRequest } from "../../api/devices";

interface DeviceState {
  devices:Device[];
  selectedDevice:Device|null;
  deviceLocations:Record<string,DeviceLocation>;
  loading:boolean;
  error:string|null;
}
const initialState:DeviceState={devices:[],selectedDevice:null,deviceLocations:{},loading:false,error:null};

export const fetchDevices=createAsyncThunk("devices/fetchAll",async()=>deviceService.getDevices());
export const fetchDevice=createAsyncThunk("devices/fetchOne",async(deviceId:string)=>deviceService.getDevice(deviceId));
export const addDevice=createAsyncThunk("devices/add",async(data:AddDeviceRequest)=>deviceService.addDevice(data));
export const updateDevice=createAsyncThunk("devices/update",async({deviceId,data}:{deviceId:string;data:Partial<AddDeviceRequest>})=>deviceService.updateDevice(deviceId,data));
export const deleteDevice=createAsyncThunk("devices/delete",async(deviceId:string)=>{await deviceService.deleteDevice(deviceId);return deviceId;});
export const fetchDeviceLocation=createAsyncThunk("devices/fetchLocation",async(deviceId:string)=>{
  const result=await deviceService.getLastKnownLocation(deviceId);
  return result.location?{deviceId,location:result.location}:null;
});
export const reportLostDevice=createAsyncThunk("devices/reportLost",async(input:{
  deviceId:string;classification:"lost"|"suspected_theft"|"confirmed_theft"|"missing"|"compromised";
  description:string;lastKnownAt?:string;lastKnownLocation?:{label?:string};
})=>deviceService.reportLostDevice(input));

const deviceSlice=createSlice({
  name:"devices",initialState,
  reducers:{
    selectDevice:(state,action:PayloadAction<Device|null>)=>{state.selectedDevice=action.payload;},
    updateDeviceLocation:(state,action:PayloadAction<{deviceId:string;location:DeviceLocation}>)=>{
      state.deviceLocations[action.payload.deviceId]=action.payload.location;
      const device=state.devices.find(d=>d.id===action.payload.deviceId);
      if(device) device.lastLocation=action.payload.location;
      if(state.selectedDevice?.id===action.payload.deviceId) state.selectedDevice.lastLocation=action.payload.location;
    },
    clearError:(state)=>{state.error=null;},
  },
  extraReducers:(builder)=>{
    builder
      .addCase(fetchDevices.pending,(state)=>{state.loading=true;state.error=null;})
      .addCase(fetchDevices.fulfilled,(state,action)=>{state.loading=false;state.devices=action.payload;})
      .addCase(fetchDevices.rejected,(state,action)=>{state.loading=false;state.error=action.error.message||"Failed to fetch devices";})
      .addCase(fetchDevice.fulfilled,(state,action)=>{state.selectedDevice=action.payload;})
      .addCase(addDevice.pending,(state)=>{state.loading=true;state.error=null;})
      .addCase(addDevice.fulfilled,(state,action)=>{state.loading=false;state.devices.push(action.payload);})
      .addCase(addDevice.rejected,(state,action)=>{state.loading=false;state.error=action.error.message||"Failed to register device";})
      .addCase(updateDevice.fulfilled,(state,action)=>{
        const index=state.devices.findIndex(d=>d.id===action.payload.id);
        if(index!==-1) state.devices[index]=action.payload;
        if(state.selectedDevice?.id===action.payload.id) state.selectedDevice=action.payload;
      })
      .addCase(deleteDevice.fulfilled,(state,action)=>{
        state.devices=state.devices.filter(d=>d.id!==action.payload);
        if(state.selectedDevice?.id===action.payload) state.selectedDevice=null;
        delete state.deviceLocations[action.payload];
      })
      .addCase(fetchDeviceLocation.fulfilled,(state,action)=>{
        if(action.payload) {
          state.deviceLocations[action.payload.deviceId]=action.payload.location;
          const device=state.devices.find(d=>d.id===action.payload!.deviceId);
          if(device) device.lastLocation=action.payload.location;
        }
      });
  },
});
export const {selectDevice,updateDeviceLocation,clearError}=deviceSlice.actions;
export default deviceSlice.reducer;
