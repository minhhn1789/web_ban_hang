import { PrismaClient } from "@prisma/client";
import { createApp } from "./app.js";

const db = new PrismaClient();
createApp(db).listen(3000, () => console.log("Nhà Hoa đang chạy tại cổng 3000."));
