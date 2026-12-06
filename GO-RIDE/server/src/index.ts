import "dotenv/config";
import express from "express";
import http from "node:http";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import { PrismaClient, Role, BookingStatus, TripStatus } from "@prisma/client";
import { z } from "zod";

const db = new PrismaClient();
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: process.env.CLIENT_ORIGIN, credentials: true } });
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN, credentials: true }));
app.use(express.json({ limit: "32kb" }));
app.use("/api", rateLimit({ windowMs: 60_000, limit: 120 }));
const accessSecret = process.env.JWT_ACCESS_SECRET!;
const refreshSecret = process.env.JWT_REFRESH_SECRET!;
if (!accessSecret || accessSecret.length < 32 || !refreshSecret || refreshSecret.length < 32) {
  throw new Error("JWT secrets must be configured with at least 32 characters");
}
type AuthUser = { id: string; role: Role };
declare global { namespace Express { interface Request { auth?: AuthUser } } }

const signAccess = (u: AuthUser) => jwt.sign(u, accessSecret, { expiresIn: "15m" });
const signRefresh = (u: AuthUser) => jwt.sign(u, refreshSecret, { expiresIn: "14d" });
const auth = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  try {
    const token = req.headers.authorization?.replace(/^Bearer /, "");
    if (!token) return res.status(401).json({ error: "Authentication required" });
    req.auth = jwt.verify(token, accessSecret) as AuthUser;
    next();
  } catch { return res.status(401).json({ error: "Invalid or expired token" }); }
};
const allow = (...roles: Role[]) => (req: express.Request, res: express.Response, next: express.NextFunction) =>
  req.auth && roles.includes(req.auth.role) ? next() : res.status(403).json({ error: "Forbidden" });

app.get("/api/health", (_req, res) => res.json({ ok: true, service: "GO-RIDE API" }));

app.post("/api/auth/register", async (req, res) => {
  const parsed = z.object({ name:z.string().min(2).max(80), email:z.string().email(), phone:z.string().optional(),
    password:z.string().min(10).max(100), role:z.enum(["RIDER","DRIVER"]).default("RIDER") }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const d = parsed.data;
  try {
    const user = await db.user.create({ data: { name:d.name, email:d.email.toLowerCase(), phone:d.phone,
      passwordHash:await bcrypt.hash(d.password, 12), role:d.role } });
    if (d.role === "DRIVER") await db.driver.create({ data: { userId:user.id } });
    const identity = { id:user.id, role:user.role };
    const refresh = signRefresh(identity);
    await db.user.update({ where:{id:user.id}, data:{refreshTokenHash:await bcrypt.hash(refresh, 10)} });
    res.status(201).json({ user:{id:user.id,name:user.name,email:user.email,role:user.role}, accessToken:signAccess(identity), refreshToken:refresh });
  } catch { res.status(409).json({ error:"Email atau nomor HP sudah digunakan" }); }
});

app.post("/api/auth/login", async (req,res) => {
  const parsed = z.object({email:z.string().email(),password:z.string()}).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({error:"Input tidak valid"});
  const user = await db.user.findUnique({where:{email:parsed.data.email.toLowerCase()}});
  if (!user || !(await bcrypt.compare(parsed.data.password,user.passwordHash))) return res.status(401).json({error:"Email atau password salah"});
  const identity = {id:user.id,role:user.role}; const refresh = signRefresh(identity);
  await db.user.update({where:{id:user.id},data:{refreshTokenHash:await bcrypt.hash(refresh,10)}});
  res.json({user:{id:user.id,name:user.name,email:user.email,role:user.role},accessToken:signAccess(identity),refreshToken:refresh});
});

app.post("/api/auth/refresh", async (req,res) => {
  try {
    const payload = jwt.verify(String(req.body.refreshToken || ""), refreshSecret) as AuthUser;
    const user = await db.user.findUnique({where:{id:payload.id}});
    if (!user?.refreshTokenHash || !(await bcrypt.compare(String(req.body.refreshToken),user.refreshTokenHash))) return res.status(401).json({error:"Refresh token invalid"});
    res.json({accessToken:signAccess({id:user.id,role:user.role})});
  } catch { res.status(401).json({error:"Refresh token invalid"}); }
});
app.post("/api/auth/logout", auth, async (req,res) => {
  await db.user.update({where:{id:req.auth!.id},data:{refreshTokenHash:null}});
  res.json({ok:true});
});

app.get("/api/me", auth, async (req,res) => {
  const user = await db.user.findUnique({where:{id:req.auth!.id},include:{driver:{include:{vehicle:true}}},omit:{passwordHash:true,refreshTokenHash:true}});
  res.json(user);
});

app.post("/api/driver/vehicle", auth, allow(Role.DRIVER), async (req,res) => {
  const p=z.object({type:z.enum(["MOTORCYCLE","CAR"]),plateNumber:z.string().min(3).max(15),brand:z.string().min(2)}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:p.error.flatten()});
  const driver=await db.driver.findUnique({where:{userId:req.auth!.id}});
  if(!driver) return res.status(404).json({error:"Profil driver tidak ditemukan"});
  const vehicle=await db.vehicle.upsert({where:{driverId:driver.id},create:{driverId:driver.id,...p.data},update:p.data});
  res.json(vehicle);
});
app.post("/api/driver/availability", auth, allow(Role.DRIVER), async (req,res) => {
  const p=z.object({online:z.boolean()}).safeParse(req.body); if(!p.success) return res.status(400).json({error:"Invalid"});
  const d=await db.driver.findUnique({where:{userId:req.auth!.id}});
  if(!d || !d.verified) return res.status(403).json({error:"Akun driver belum diverifikasi admin"});
  await db.driver.update({where:{id:d.id},data:{online:p.data.online}});
  io.emit("driver:availability",{driverId:d.id,online:p.data.online});
  res.json({online:p.data.online});
});

app.post("/api/bookings", auth, allow(Role.RIDER), async (req,res) => {
  const p=z.object({pickupLat:z.number().min(-90).max(90),pickupLng:z.number().min(-180).max(180),
    pickupLabel:z.string().min(2),destinationLat:z.number().min(-90).max(90),destinationLng:z.number().min(-180).max(180),
    destinationLabel:z.string().min(2),service:z.enum(["MOTORCYCLE","CAR"])}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:p.error.flatten()});
  const d=p.data;
  const rad=(n:number)=>n*Math.PI/180;
  const a=Math.sin(rad(d.destinationLat-d.pickupLat)/2)**2+Math.cos(rad(d.pickupLat))*Math.cos(rad(d.destinationLat))*Math.sin(rad(d.destinationLng-d.pickupLng)/2)**2;
  const km=6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
  const fare=Math.max(7000,Math.round(Number(process.env.BASE_FARE||5000)+km*Number(process.env.FARE_PER_KM||2500)));
  const booking=await db.booking.create({data:{riderId:req.auth!.id,...d,distanceKm:Number(km.toFixed(2)),estimatedFare:fare}});
  io.emit("booking:new",{bookingId:booking.id,service:d.service});
  res.status(201).json(booking);
});

app.get("/api/bookings/mine", auth, async (req,res) => {
  const where = req.auth!.role===Role.RIDER ? {riderId:req.auth!.id} : req.auth!.role===Role.DRIVER ?
    {driver:{userId:req.auth!.id}} : {};
  res.json(await db.booking.findMany({where,include:{rider:{select:{id:true,name:true,phone:true}},driver:{include:{user:{select:{name:true,phone:true}},vehicle:true}},trip:true},orderBy:{createdAt:"desc"},take:100}));
});
app.post("/api/bookings/:id/accept", auth, allow(Role.DRIVER), async (req,res) => {
  const driver=await db.driver.findUnique({where:{userId:req.auth!.id},include:{vehicle:true}});
  if(!driver?.verified || !driver.online || !driver.vehicle) return res.status(403).json({error:"Driver harus terverifikasi, online, dan memiliki kendaraan"});
  const booking=await db.booking.findUnique({where:{id:req.params.id}});
  if(!booking || booking.status!==BookingStatus.SEARCHING) return res.status(409).json({error:"Pesanan tidak tersedia"});
  const updated=await db.booking.updateMany({where:{id:booking.id,status:BookingStatus.SEARCHING},data:{status:BookingStatus.ACCEPTED,driverId:driver.id}});
  if(!updated.count) return res.status(409).json({error:"Pesanan sudah diambil"});
  io.to(`user:${booking.riderId}`).emit("booking:accepted",{bookingId:booking.id});
  res.json({ok:true});
});

app.post("/api/bookings/:id/start", auth, allow(Role.DRIVER), async (req,res) => {
  const b=await db.booking.findUnique({where:{id:req.params.id},include:{driver:true}});
  if(!b || b.driver?.userId!==req.auth!.id || b.status!==BookingStatus.ACCEPTED) return res.status(403).json({error:"Tidak berwenang"});
  const trip=await db.trip.create({data:{bookingId:b.id}});
  res.json(trip);
});
app.post("/api/trips/:id/finish", auth, async (req,res) => {
  const t=await db.trip.findUnique({where:{id:req.params.id},include:{booking:{include:{driver:true}}}});
  if(!t || t.status!==TripStatus.IN_PROGRESS || (req.auth!.id!==t.booking.riderId && req.auth!.id!==t.booking.driver?.userId)) return res.status(403).json({error:"Tidak berwenang"});
  await db.trip.update({where:{id:t.id},data:{status:TripStatus.COMPLETED,endedAt:new Date()}});
  await db.liveLocation.deleteMany({where:{tripId:t.id}});
  io.to(`trip:${t.id}`).emit("trip:finished",{tripId:t.id});
  res.json({ok:true});
});

const activeTripFor = async (tripId:string,userId:string) => {
  const t=await db.trip.findUnique({where:{id:tripId},include:{booking:{include:{driver:true}}}});
  return t && t.status===TripStatus.IN_PROGRESS && (t.booking.riderId===userId || t.booking.driver?.userId===userId) ? t : null;
};
app.post("/api/trips/:id/location-consent", auth, async (req,res) => {
  const p=z.object({consent:z.boolean()}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:"Invalid"});
  const t=await activeTripFor(req.params.id,req.auth!.id); if(!t) return res.status(403).json({error:"Trip tidak aktif atau bukan milik Anda"});
  res.json({consentRecorded:p.data.consent,tripId:t.id});
});
app.post("/api/trips/:id/location", auth, async (req,res) => {
  const t=await activeTripFor(req.params.id,req.auth!.id); if(!t) return res.status(403).json({error:"Trip tidak aktif atau bukan milik Anda"});
  const p=z.object({lat:z.number().min(-90).max(90),lng:z.number().min(-180).max(180),accuracy:z.number().optional()}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:"Koordinat tidak valid"});
  const loc=await db.liveLocation.create({data:{tripId:t.id,userId:req.auth!.id,...p.data}});
  io.to(`trip:${t.id}`).emit("location:update",{userId:req.auth!.id,lat:loc.lat,lng:loc.lng,accuracy:loc.accuracy,createdAt:loc.createdAt});
  res.json({ok:true});
});

app.post("/api/sos", auth, async (req,res) => {
  const p=z.object({tripId:z.string().optional(),message:z.string().min(3).max(500),lat:z.number().optional(),lng:z.number().optional()}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:p.error.flatten()});
  if(p.data.tripId && !(await activeTripFor(p.data.tripId,req.auth!.id))) return res.status(403).json({error:"Trip tidak aktif atau bukan milik Anda"});
  const alert=await db.emergencyAlert.create({data:{userId:req.auth!.id,...p.data}});
  io.emit("emergency:new",{alertId:alert.id});
  res.status(201).json(alert);
});

app.get("/api/admin/active-trips", auth, allow(Role.ADMIN), async (req, res) => {
  const trips = await db.trip.findMany({
    where: { status: TripStatus.IN_PROGRESS },
    include: {
      booking: {
        include: {
          rider: { select: { id: true, name: true } },
          driver: { include: { user: { select: { id: true, name: true } } } }
        }
      },
      locations: { orderBy: { createdAt: "desc" }, take: 2 }
    }
  });

  await db.adminActivityLog.create({
    data: {
      adminId: req.auth!.id,
      action: "READ_ACTIVE_TRIP_LOCATIONS",
      resourceId: "active-trips"
    }
  });

  res.json(trips.map(t => ({
    id: t.id,
    startedAt: t.startedAt,
    booking: t.booking,
    latestLocations: t.locations
  })));
});
app.get("/api/admin/emergencies", auth, allow(Role.ADMIN), async (_req,res) => {
  res.json(await db.emergencyAlert.findMany({where:{status:{not:"RESOLVED"}},include:{user:{select:{name:true,phone:true}},reports:true},orderBy:{createdAt:"desc"}}));
});
app.post("/api/admin/emergencies/:id/report", auth, allow(Role.ADMIN), async (req,res) => {
  const p=z.object({note:z.string().min(3).max(1000),status:z.enum(["OPEN","ACKNOWLEDGED","RESOLVED"])}).safeParse(req.body);
  if(!p.success) return res.status(400).json({error:p.error.flatten()});
  const alert=await db.emergencyAlert.findUnique({where:{id:req.params.id}}); if(!alert) return res.status(404).json({error:"Not found"});
  const report=await db.emergencyReport.create({data:{alertId:alert.id,adminId:req.auth!.id,note:p.data.note}});
  await db.emergencyAlert.update({where:{id:alert.id},data:{status:p.data.status}});
  await db.adminActivityLog.create({data:{adminId:req.auth!.id,action:"UPDATE_EMERGENCY",resourceId:alert.id}});
  res.json(report);
});
app.get("/api/admin/drivers/pending", auth, allow(Role.ADMIN), async (_req,res) => res.json(await db.driver.findMany({where:{verified:false},include:{user:{select:{id:true,name:true,email:true}},vehicle:true}})));
app.post("/api/admin/drivers/:id/verify", auth, allow(Role.ADMIN), async (req,res) => {
  const p=z.object({verified:z.boolean()}).safeParse(req.body); if(!p.success) return res.status(400).json({error:"Invalid"});
  const d=await db.driver.update({where:{id:req.params.id},data:{verified:p.data.verified}});
  await db.adminActivityLog.create({data:{adminId:req.auth!.id,action:p.data.verified?"VERIFY_DRIVER":"REJECT_DRIVER",resourceId:d.id}});
  res.json(d);
});

io.use((socket,next) => {
  try {
    const token=String(socket.handshake.auth?.token||"");
    const user=jwt.verify(token,accessSecret) as AuthUser;
    (socket.data as any).user=user; next();
  } catch { next(new Error("Unauthorized")); }
});
io.on("connection", socket => {
  const user=(socket.data as any).user as AuthUser;
  socket.join(`user:${user.id}`);
  socket.on("trip:join", async (tripId:string) => {
    if(typeof tripId!=="string") return;
    const t=await activeTripFor(tripId,user.id);
    if(t) socket.join(`trip:${tripId}`);
  });
});

const port=Number(process.env.PORT||4000);
server.listen(port,()=>console.log(`GO-RIDE API listening on ${port}`));
