const Course = require('../models/course');
const Section = require('../models/section');

// ================ Create Section ================
exports.createSection = async (req, res) => {
    try {
        // Extract data from request body
        const { sectionName, courseId } = req.body;

        // Validate required fields
        if (!sectionName || !courseId) {
            return res.status(400).json({
                success: false,
                message: 'All fields are required'
            });
        }

        // Create a new section in the database
        const newSection = await Section.create({
            sectionName
        });

        // Add the new section ID to the course content
        await Course.findByIdAndUpdate(
            courseId,
            {
                $push: {
                    courseContent: newSection._id
                }
            },
            { new: true }
        );

        // Fetch updated course details with populated sections
        const updatedCourseDetails = await Course.findById(courseId)
            .populate({
                path: 'courseContent',
                populate: {
                    path: 'subSection'
                }
            });

        return res.status(200).json({
            success: true,
            updatedCourseDetails,
            message: 'Section created successfully'
        });

    } catch (error) {
        console.log('Error while creating section:', error);

        return res.status(500).json({
            success: false,
            error: error.message,
            message: 'Error while creating section'
        });
    }
};


// ================ Update Section ================
exports.updateSection = async (req, res) => {
    try {
        // Extract data from request body
        const { sectionName, sectionId, courseId } = req.body;

        // Validate required fields
        if (!sectionId || !sectionName || !courseId) {
            return res.status(400).json({
                success: false,
                message: 'All fields are required'
            });
        }

        // Update section name in the database
        const updatedSection = await Section.findByIdAndUpdate(
            sectionId,
            { sectionName },
            { new: true, runValidators: true }
        );

        // Check if section exists
        if (!updatedSection) {
            return res.status(404).json({
                success: false,
                message: 'Section not found'
            });
        }

        // Fetch updated course details
        const updatedCourseDetails = await Course.findById(courseId)
            .populate({
                path: 'courseContent',
                populate: {
                    path: 'subSection'
                }
            });

        return res.status(200).json({
            success: true,
            data: updatedCourseDetails,
            message: 'Section updated successfully'
        });

    } catch (error) {
        console.log('Error while updating section:', error);

        return res.status(500).json({
            success: false,
            error: error.message,
            message: 'Error while updating section'
        });
    }
};


// ================ Delete Section ================
exports.deleteSection = async (req, res) => {
    try {
        // Extract data from request body
        const { sectionId, courseId } = req.body;

        // Validate required fields
        if (!sectionId || !courseId) {
            return res.status(400).json({
                success: false,
                message: 'All fields are required'
            });
        }

        // Delete section from the database
        const deletedSection = await Section.findByIdAndDelete(sectionId);

        // Check if section exists
        if (!deletedSection) {
            return res.status(404).json({
                success: false,
                message: 'Section not found'
            });
        }

        // Fetch updated course details
        const updatedCourseDetails = await Course.findByIdAndUpdate(
            courseId,
            {
                $pull: {
                    courseContent: sectionId
                }
            },
            { new: true }
        ).populate({
            path: 'courseContent',
            populate: {
                path: 'subSection'
            }
        });

        return res.status(200).json({
            success: true,
            data: updatedCourseDetails,
            message: 'Section deleted successfully'
        });

    } catch (error) {
        console.log('Error while deleting section:', error);

        return res.status(500).json({
            success: false,
            error: error.message,
            message: 'Error while deleting section'
        });
    }
};
