const mongoose = require("mongoose");

const Course = require("../models/course");
const RatingAndReview = require("../models/ratingAndReview");

const { isValidObjectId } = mongoose;

// ==========================================
// Helper Functions
// ==========================================

const sendResponse = (res, statusCode, success, message, data = null, extra = {}) => {
    return res.status(statusCode).json({
        success,
        message,
        ...(data !== null && { data }),
        ...extra,
    });
};

const isValidRating = (rating) => {
    const value = Number(rating);

    return (
        rating !== undefined &&
        rating !== null &&
        String(rating).trim() !== "" &&
        Number.isInteger(value) &&
        value >= 1 &&
        value <= 5
    );
};

const isValidReview = (review) => {
    return (
        typeof review === "string" &&
        review.trim().length >= 5 &&
        review.trim().length <= 1000
    );
};

const validateRatingAndReview = (rating, review) => {
    if (!isValidRating(rating)) {
        return "Rating must be an integer between 1 and 5";
    }

    if (!isValidReview(review)) {
        return "Review must be between 5 and 1000 characters";
    }

    return null;
};

const handleServerError = (res, error, context, message) => {
    console.error(`${context}:`, error);

    if (error.code === 11000) {
        return sendResponse(
            res,
            409,
            false,
            "You have already reviewed this course"
        );
    }

    return sendResponse(res, 500, false, message);
};

// ==========================================
// Create Rating
// ==========================================

exports.createRating = async (req, res) => {
    const session = await mongoose.startSession();

    try {
        const { rating, review, courseId } = req.body;
        const userId = req.user.id;

        if (!courseId) {
            return sendResponse(
                res,
                400,
                false,
                "Course ID is required"
            );
        }

        if (!isValidObjectId(courseId)) {
            return sendResponse(
                res,
                400,
                false,
                "Invalid course ID"
            );
        }

        const validationError = validateRatingAndReview(
            rating,
            review
        );

        if (validationError) {
            return sendResponse(
                res,
                400,
                false,
                validationError
            );
        }

        let ratingReview;

        await session.withTransaction(async () => {
            // Check course enrollment
            const course = await Course.findOne({
                _id: courseId,
                studentsEnrolled: userId,
            }).session(session);

            if (!course) {
                const error = new Error(
                    "You must be enrolled in this course to review it"
                );
                error.statusCode = 403;
                throw error;
            }

            // Prevent duplicate reviews
            const existingReview = await RatingAndReview.findOne({
                course: courseId,
                user: userId,
            }).session(session);

            if (existingReview) {
                const error = new Error(
                    "You have already reviewed this course. Please update your review instead."
                );
                error.statusCode = 409;
                throw error;
            }

            // Create review
            const [createdReview] = await RatingAndReview.create(
                [
                    {
                        user: userId,
                        course: courseId,
                        rating: Number(rating),
                        review: review.trim(),
                    },
                ],
                { session }
            );

            ratingReview = createdReview;

            // Link review to course
            await Course.findByIdAndUpdate(
                courseId,
                {
                    $addToSet: {
                        ratingAndReviews: createdReview._id,
                    },
                },
                { session }
            );
        });

        return sendResponse(
            res,
            201,
            true,
            "Rating and review created successfully",
            ratingReview
        );

    } catch (error) {
        if (error.statusCode) {
            return sendResponse(
                res,
                error.statusCode,
                false,
                error.message
            );
        }

        return handleServerError(
            res,
            error,
            "Create Rating Error",
            "Internal server error while creating review"
        );

    } finally {
        await session.endSession();
    }
};

// ==========================================
// Update Rating
// ==========================================

exports.updateRating = async (req, res) => {
    try {
        const { rating, review } = req.body;
        const { reviewId } = req.params;
        const userId = req.user.id;

        if (!isValidObjectId(reviewId)) {
            return sendResponse(
                res,
                400,
                false,
                "Invalid review ID"
            );
        }

        const validationError = validateRatingAndReview(
            rating,
            review
        );

        if (validationError) {
            return sendResponse(
                res,
                400,
                false,
                validationError
            );
        }

        const updatedReview = await RatingAndReview.findOneAndUpdate(
            {
                _id: reviewId,
                user: userId,
            },
            {
                $set: {
                    rating: Number(rating),
                    review: review.trim(),
                },
            },
            {
                new: true,
                runValidators: true,
            }
        );

        if (!updatedReview) {
            return sendResponse(
                res,
                404,
                false,
                "Review not found or you are not authorized to update it"
            );
        }

        return sendResponse(
            res,
            200,
            true,
            "Review updated successfully",
            updatedReview
        );

    } catch (error) {
        return handleServerError(
            res,
            error,
            "Update Rating Error",
            "Internal server error while updating review"
        );
    }
};

// ==========================================
// Delete Rating
// ==========================================

exports.deleteRating = async (req, res) => {
    const session = await mongoose.startSession();

    try {
        const { reviewId } = req.params;
        const userId = req.user.id;

        if (!isValidObjectId(reviewId)) {
            return sendResponse(
                res,
                400,
                false,
                "Invalid review ID"
            );
        }

        await session.withTransaction(async () => {
            // Only review owner can delete
            const deletedReview = await RatingAndReview.findOneAndDelete(
                {
                    _id: reviewId,
                    user: userId,
                },
                { session }
            );

            if (!deletedReview) {
                const error = new Error(
                    "Review not found or you are not authorized to delete it"
                );
                error.statusCode = 404;
                throw error;
            }

            // Remove review reference from course
            await Course.findByIdAndUpdate(
                deletedReview.course,
                {
                    $pull: {
                        ratingAndReviews: deletedReview._id,
                    },
                },
                { session }
            );
        });

        return sendResponse(
            res,
            200,
            true,
            "Review deleted successfully"
        );

    } catch (error) {
        if (error.statusCode) {
            return sendResponse(
                res,
                error.statusCode,
                false,
                error.message
            );
        }

        return handleServerError(
            res,
            error,
            "Delete Rating Error",
            "Internal server error while deleting review"
        );

    } finally {
        await session.endSession();
    }
};

// ==========================================
// Get Average Rating
// ==========================================

exports.getAverageRating = async (req, res) => {
    try {
        const { courseId } = req.params;

        if (!isValidObjectId(courseId)) {
            return sendResponse(
                res,
                400,
                false,
                "Invalid course ID"
            );
        }

        const [statistics] = await RatingAndReview.aggregate([
            {
                $match: {
                    course: new mongoose.Types.ObjectId(courseId),
                },
            },
            {
                $group: {
                    _id: "$course",
                    averageRating: { $avg: "$rating" },
                    totalReviews: { $sum: 1 },
                    highestRating: { $max: "$rating" },
                    lowestRating: { $min: "$rating" },
                },
            },
        ]);

        const result = statistics || {
            averageRating: 0,
            totalReviews: 0,
            highestRating: 0,
            lowestRating: 0,
        };

        return sendResponse(
            res,
            200,
            true,
            "Rating statistics fetched successfully",
            {
                averageRating: Number(
                    (result.averageRating || 0).toFixed(2)
                ),
                totalReviews: result.totalReviews,
                highestRating: result.highestRating,
                lowestRating: result.lowestRating,
            }
        );

    } catch (error) {
        return handleServerError(
            res,
            error,
            "Average Rating Error",
            "Error fetching rating statistics"
        );
    }
};

// ==========================================
// Get Rating Distribution
// ==========================================

exports.getRatingDistribution = async (req, res) => {
    try {
        const { courseId } = req.params;

        if (!isValidObjectId(courseId)) {
            return sendResponse(
                res,
                400,
                false,
                "Invalid course ID"
            );
        }

        const distribution = await RatingAndReview.aggregate([
            {
                $match: {
                    course: new mongoose.Types.ObjectId(courseId),
                },
            },
            {
                $group: {
                    _id: "$rating",
                    count: { $sum: 1 },
                },
            },
        ]);

        const ratings = {
            5: 0,
            4: 0,
            3: 0,
            2: 0,
            1: 0,
        };

        distribution.forEach(({ _id, count }) => {
            ratings[_id] = count;
        });

        return sendResponse(
            res,
            200,
            true,
            "Rating distribution fetched successfully",
            ratings
        );

    } catch (error) {
        return handleServerError(
            res,
            error,
            "Rating Distribution Error",
            "Error fetching rating distribution"
        );
    }
};

// ==========================================
// Get All Reviews
// ==========================================

exports.getAllRatingReview = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 10,
            sort = "newest",
            courseId,
            rating,
        } = req.query;

        const pageNumber = Math.max(
            1,
            parseInt(page, 10) || 1
        );

        const limitNumber = Math.min(
            50,
            Math.max(1, parseInt(limit, 10) || 10)
        );

        const sortOptions = {
            newest: { createdAt: -1 },
            oldest: { createdAt: 1 },
            highest: { rating: -1, createdAt: -1 },
            lowest: { rating: 1, createdAt: -1 },
        };

        if (!sortOptions[sort]) {
            return sendResponse(
                res,
                400,
                false,
                "Invalid sorting option"
            );
        }

        const filter = {};

        // Filter by course
        if (courseId) {
            if (!isValidObjectId(courseId)) {
                return sendResponse(
                    res,
                    400,
                    false,
                    "Invalid course ID"
                );
            }

            filter.course = courseId;
        }

        // Filter by rating
        if (rating !== undefined) {
            if (!isValidRating(rating)) {
                return sendResponse(
                    res,
                    400,
                    false,
                    "Rating must be between 1 and 5"
                );
            }

            filter.rating = Number(rating);
        }

        const [totalReviews, reviews] = await Promise.all([
            RatingAndReview.countDocuments(filter),

            RatingAndReview.find(filter)
                .sort(sortOptions[sort])
                .skip((pageNumber - 1) * limitNumber)
                .limit(limitNumber)
                .populate({
                    path: "user",
                    select: "firstName lastName image",
                })
                .populate({
                    path: "course",
                    select: "courseName",
                })
                .lean(),
        ]);

        const totalPages = Math.ceil(
            totalReviews / limitNumber
        );

        return sendResponse(
            res,
            200,
            true,
            "Reviews fetched successfully",
            reviews,
            {
                pagination: {
                    currentPage: pageNumber,
                    totalPages,
                    totalReviews,
                    limit: limitNumber,
                    hasNextPage: pageNumber < totalPages,
                    hasPreviousPage: pageNumber > 1,
                },
            }
        );

    } catch (error) {
        return handleServerError(
            res,
            error,
            "Get All Reviews Error",
            "Error fetching reviews"
        );
    }
};

// ==========================================
// Get Single Review
// ==========================================

exports.getSingleRatingReview = async (req, res) => {
    try {
        const { reviewId } = req.params;

        if (!isValidObjectId(reviewId)) {
            return sendResponse(
                res,
                400,
                false,
                "Invalid review ID"
            );
        }

        const review = await RatingAndReview.findById(reviewId)
            .populate({
                path: "user",
                select: "firstName lastName image",
            })
            .populate({
                path: "course",
                select: "courseName",
            })
            .lean();

        if (!review) {
            return sendResponse(
                res,
                404,
                false,
                "Review not found"
            );
        }

        return sendResponse(
            res,
            200,
            true,
            "Review fetched successfully",
            review
        );

    } catch (error) {
        return handleServerError(
            res,
            error,
            "Get Single Review Error",
            "Error fetching review"
        );
    }
};
