const express = require("express");
const cors = require("cors");
const {errorHandler} = require("./middleware/errorHandler");

const authRoutes=require('./routes/auth');
const documentRoutes=require('./routes/documents')
const folderRoutes=require('./routes/folders')
const memberRoutes=require('./routes/member');
const workspaceRoutes=require('./routes/workspace');
const aiRoutes = require('./routes/ai');
const invitationRoutes = require('./routes/invitations');
const eventRoutes = require('./routes/events');
const imageRoutes = require('./routes/images')
const workspaceMembersRoutes= require('./routes/workspaceMembers');
const app = express();

const ALLOWED_ORIGINS = [
  process.env.CLIENT_URL,
  'https://intellinote-five.vercel.app',
  'http://localhost:3000',
].filter(Boolean);

app.use(cors({
  origin: function (origin, callback) {
    // requests with no origin (curl, server-to-server, some mobile clients) are allowed
    if (!origin || ALLOWED_ORIGINS.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`CORS blocked for origin: ${origin}`));
    }
  },
  credentials: true,
}));
app.use(express.json({limit:'10mb'}));


// check backend
app.get("/", (req, res) => {
  res.send("Backend root working");
});

// Routes
app.use("/api/auth", authRoutes);
app.use("/api/invitations", invitationRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/workspaces", workspaceRoutes);
app.use("/api/workspaces/:workspaceId/members", memberRoutes);
app.use("/api/workspaces/:workspaceId/folders",folderRoutes);
app.use("/api/workspaces/:workspaceId/documents",documentRoutes);
app.use('/api/workspaces/:workspaceId/documents/:documentId/ai', aiRoutes);
app.use('/api/workspaces/:workspaceId/images',imageRoutes);
app.use('/api/workspaces/:workspaceId/members', workspaceMembersRoutes);
// error handler 
app.use(errorHandler);

module.exports=app
/*
Folder info    
"title": "First Folder",
    "user": "694e72c349ca561bce55ca46",
    "isArchived": false,
    "_id": "694e73a6b01a519689943d1a",
    "createdAt": "2025-12-26T11:38:14.899Z",
    "updatedAt": "2025-12-26T11:38:14.899Z",
    "__v": 0

Note
{
    "title": "Finish backend",
    "content": "Complete filtering APIs",
    "user": "694e72c349ca561bce55ca46",
    "folder": null,
    "tags": [],
    "isArchived": false,
    "isPinned": false,
    "_id": "694e73fbb01a519689943d1c",
    "createdAt": "2025-12-26T11:39:39.949Z",
    "updatedAt": "2025-12-26T11:39:39.949Z",
    "__v": 0
}

http://localhost:5000/notes/694e73fbb01a519689943d1c/tags
*/