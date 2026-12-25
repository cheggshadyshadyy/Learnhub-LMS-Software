const Profile = require('../models/profile');
const User = require('../models/user');
const CourseProgress = require('../models/courseProgress');
const Course = require('../models/course');

const {
    uploadImageToCloudinary,
    deleteResourceFromCloudinary,
} = require('../utils/imageUploader');

const { convertSecondsToDuration } = require('../utils/secToDuration');

// Helper: Handle server errors
const handleServerError = (res, error, message) => {
    console.error(`${message}:`, error);

    return res.status(500).json({
        success: false,
        message,
        error: error.message,
    });
};

// Helper: Get populated user details
const getPopulatedUser = (userId) => {
    return User.findById(userId).populate('additionalDetails');
};


// ================ Update Profile ================
exports.updateProfile = async (req, res) => {
    try {
        const userId = req.user.id;

        const {
            gender = '',
            dateOfBirth = '',
            about = '',
            contactNumber = '',
            firstName,
            lastName,
        } = req.body;

        // Find user
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found',
            });
        }

        // Find associated profile
        const profile = await Profile.findById(user.additionalDetails);

        if (!profile) {
            return res.status(404).json({
                success: false,
                message: 'Profile details not found',
            });
        }

        // Update user fields only when provided
        if (firstName !== undefined) user.firstName = firstName;
        if (lastName !== undefined) user.lastName = lastName;

        // Update profile fields
        profile.gender = gender;
        profile.dateOfBirth = dateOfBirth;
        profile.about = about;
        profile.contactNumber = contactNumber;

        // Save both documents
        await Promise.all([
            user.save(),
            profile.save(),
        ]);

        const updatedUserDetails = await getPopulatedUser(userId);

        return res.status(200).json({
            success: true,
            updatedUserDetails,
            message: 'Profile updated successfully',
        });

    } catch (error) {
        return handleServerError(
            res,
            error,
            'Error while updating profile'
        );
    }
};


// ================ Delete Account ================
exports.deleteAccount = async (req, res) => {
    try {
        const userId = req.user.id;

        // Find user
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found',
            });
        }

        // Remove user from all enrolled courses
        await Course.updateMany(
            { studentsEnrolled: userId },
            { $pull: { studentsEnrolled: userId } }
        );

        // Delete associated course progress
        await CourseProgress.deleteMany({ userId });

        // Delete profile
        if (user.additionalDetails) {
            await Profile.findByIdAndDelete(user.additionalDetails);
        }

        // Delete user account
        await User.findByIdAndDelete(userId);

        // Delete profile image from Cloudinary
        // This is done after database deletion to avoid blocking
        // account deletion if Cloudinary is temporarily unavailable.
        if (user.image) {
            try {
                await deleteResourceFromCloudinary(user.image);
            } catch (cloudinaryError) {
                console.error(
                    'Failed to delete profile image from Cloudinary:',
                    cloudinaryError
                );
            }
        }

        return res.status(200).json({
            success: true,
            message: 'Account deleted successfully',
        });

    } catch (error) {
        return handleServerError(
            res,
            error,
            'Error while deleting account'
        );
    }
};


// ================ Get User Details ================
exports.getUserDetails = async (req, res) => {
    try {
        const userId = req.user.id;

        const userDetails = await getPopulatedUser(userId);

        if (!userDetails) {
            return res.status(404).json({
                success: false,
                message: 'User not found',
            });
        }

        return res.status(200).json({
            success: true,
            data: userDetails,
            message: 'User data fetched successfully',
        });

    } catch (error) {
        return handleServerError(
            res,
            error,
            'Error while fetching user details'
        );
    }
};


// ================ Update User Profile Image ================
exports.updateUserProfileImage = async (req, res) => {
    try {
        const userId = req.user.id;
        const profileImage = req.files?.profileImage;

        // Validate uploaded image
        if (!profileImage) {
            return res.status(400).json({
                success: false,
                message: 'Profile image is required',
            });
        }

        // Find user
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                message: 'User not found',
            });
        }

        // Upload new image
        const uploadedImage = await uploadImageToCloudinary(
            profileImage,
            process.env.FOLDER_NAME,
            1000,
            1000
        );

        if (!uploadedImage?.secure_url) {
            return res.status(500).json({
                success: false,
                message: 'Image upload failed',
            });
        }

        const oldImage = user.image;

        // Update image in database
        user.image = uploadedImage.secure_url;
        await user.save();

        // Delete old image after successful update
        if (oldImage) {
            try {
                await deleteResourceFromCloudinary(oldImage);
            } catch (cloudinaryError) {
                console.error(
                    'Failed to delete old profile image:',
                    cloudinaryError
                );
            }
        }

        const updatedUserDetails = await getPopulatedUser(userId);

        return res.status(200).json({
            success: true,
            message: 'Profile image updated successfully',
            data: updatedUserDetails,
        });

    } catch (error) {
        return handleServerError(
            res,
            error,
            'Error while updating user profile image'
        );
    }
};


// ================ Get Enrolled Courses ================
exports.getEnrolledCourses = async (req, res) => {
    try {
        const userId = req.user.id;

        // Fetch user and populated courses
        const userDetails = await User.findById(userId)
            .populate({
                path: 'courses',
                populate: {
                    path: 'courseContent',
                    populate: {
                        path: 'subSection',
                    },
                },
            })
            .lean();

        if (!userDetails) {
            return res.status(404).json({
                success: false,
                message: 'User not found',
            });
        }

        const courses = userDetails.courses || [];

        // Fetch all course progress records in one query
        const courseIds = courses.map((course) => course._id);

        const progressRecords = await CourseProgress.find({
            userId,
            courseID: { $in: courseIds },
        }).lean();

        // Create a lookup map for course progress
        const progressMap = new Map(
            progressRecords.map((progress) => [
                progress.courseID.toString(),
                progress.completedVideos?.length || 0,
            ])
        );

        // Calculate duration and progress for each course
        const enrolledCourses = courses.map((course) => {
            let totalDurationInSeconds = 0;

            const totalSubsections = (course.courseContent || []).reduce(
                (total, section) => {
                    const subsections = section.subSection || [];

                    totalDurationInSeconds += subsections.reduce(
                        (duration, subsection) => {
                            return duration + (
                                Number(subsection.timeDuration) || 0
                            );
                        },
                        0
                    );

                    return total + subsections.length;
                },
                0
            );

            const completedVideos =
                progressMap.get(course._id.toString()) || 0;

            const progressPercentage = totalSubsections === 0
                ? 100
                : Math.min(
                    100,
                    Number(
                        (
                            (completedVideos / totalSubsections) * 100
                        ).toFixed(2)
                    )
                );

            return {
                ...course,
                totalDuration: convertSecondsToDuration(
                    totalDurationInSeconds
                ),
                progressPercentage,
            };
        });

        return res.status(200).json({
            success: true,
            data: enrolledCourses,
        });

    } catch (error) {
        return handleServerError(
            res,
            error,
            'Error while fetching enrolled courses'
        );
    }
};


// ================ Instructor Dashboard ================
exports.instructorDashboard = async (req, res) => {
    try {
        const instructorId = req.user.id;

        const courses = await Course.find({
            instructor: instructorId,
        })
            .select('courseName courseDescription price studentsEnrolled')
            .lean();

        const courseData = courses.map((course) => {
            const totalStudentsEnrolled =
                course.studentsEnrolled?.length || 0;

            const totalAmountGenerated =
                totalStudentsEnrolled * (course.price || 0);

            return {
                _id: course._id,
                courseName: course.courseName,
                courseDescription: course.courseDescription,
                totalStudentsEnrolled,
                totalAmountGenerated,
            };
        });

        return res.status(200).json({
            success: true,
            courses: courseData,
            message: 'Instructor dashboard data fetched successfully',
        });

    } catch (error) {
        return handleServerError(
            res,
            error,
            'Error while fetching instructor dashboard'
        );
    }
};
