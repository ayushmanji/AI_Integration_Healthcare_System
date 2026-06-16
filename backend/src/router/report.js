const express = require('express');
const axios = require('axios'); // ✅ Added axios
const reportRouter = express.Router();
const { Report } = require('../models/Reports');
const { userAuth } = require('../middleware/authmiddle');
const { upload, cloudinary } = require('../cloudinary/cloudinary');
const { analyzeFileBase64 } = require('../gemini-api/gemini');

// ✅ Upload Report
reportRouter.post('/upload', userAuth, upload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'File is required' });
        }

        // 1. Manually upload to Cloudinary using the buffer
        const uploadStream = await new Promise((resolve, reject) => {
            const stream = cloudinary.uploader.upload_stream(
                { folder: "reports", resource_type: "auto" },
                (error, result) => {
                    if (error) reject(error);
                    else resolve(result);
                }
            );
            stream.end(req.file.buffer);
        });

        // 2. Prepare for Gemini (using the same buffer!)
        const base64File = req.file.buffer.toString("base64");
        const ai = await analyzeFileBase64(base64File, req.file.mimetype);

        // 3. Save to DB
        const report = await Report.create({
            user: req.user._id,
            filename: req.file.originalname,
            fileUrl: uploadStream.secure_url, // Get URL from the manual upload result
            public_id: uploadStream.public_id,
            title: ai?.parsed?.title || 'Untitled Report',
            summary: ai?.parsed?.summary || '',
            // ... add your other fields
        });

        return res.status(200).json({ success: true, message: 'Report processed ✅', report });

    } catch (err) {
        console.error("Upload Error:", err);
        return res.status(500).json({ success: false, message: 'Server error', error: err.message });
    }
});

// ✅ Fetch My Reports (List)
reportRouter.get('/myreports', userAuth, async (req, res) => {
    try {
        const reports = await Report.find({ user: req.user._id }).sort({ createdAt: -1 });
        return res.json({ success: true, reports });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Failed to fetch reports',
            error: error.message
        });
    }
});

// ✅ Delete Report + Cloudinary
reportRouter.delete('/:id', userAuth, async (req, res) => {
    try {
        const report = await Report.findOne({ _id: req.params.id, user: req.user._id });

        if (!report) {
            return res.status(404).json({ success: false, message: 'Report not found' });
        }

        // ✅ Delete image from Cloudinary
        if (report.public_id) {
            await cloudinary.uploader.destroy(report.public_id);
        }

        await Report.findByIdAndDelete(report._id);

        return res.status(200).json({
            success: true,
            message: 'Report deleted successfully from DB & Cloudinary ✅'
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Error while deleting report',
            error: error.message
        });
    }
});

// ✅ Insights Route
reportRouter.get('/insights', userAuth, async (req, res) => {
    try {
        const reports = await Report.find({ user: req.user._id }).sort({ createdAt: -1 });

        const insights = reports.map((r) => ({
            _id: r._id,
            reportTitle: r.title || r.filename,
            summary: r.summary || "No summary available",
            explanation_en: r.explanation_en || "No explanation available",
            explanation_ro: r.explanation_ro || "No explanation available",
        }));

        return res.status(200).json({
            success: true,
            message: 'Insights fetched successfully ✅',
            insights
        });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Server error while fetching insights',
            error: error.message
        });
    }
});

// ✅ Single Report
reportRouter.get('/:id', userAuth, async (req, res) => {
    try {
        const report = await Report.findOne({ _id: req.params.id, user: req.user._id });

        if (!report) {
            return res.status(404).json({ success: false, message: 'Report not found' });
        }

        return res.json({ success: true, report });

    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Server error',
            error: error.message
        });
    }
});

module.exports = { reportRouter };