const User = require("../models/user");
const Course = require("../models/course");
const RatingAndReview = require("../models/ratingAndReview");
const mongoose = require("mongoose");

const { isValidObjectId } = mongoose;

// ================= Helper Functions =================

const sendResponse = (res, statusCode, success, message, data = null) => {
    return res.status(statusCode).json({
        success,
        message,
        ...(data !== null && { data }),
    });
};

// ================= Create Rating =================

exports.createRating = async (req, res) => {
    try {
        const { rating, review, courseId } = req.body;
        const userId = req.user.id;

        // Validate required fields
        if (rating === undefined || !review?.trim() || !courseId) {
            return sendResponse(
                res,
                400,
                false,
                "Rating, review and course ID are required"
            );
        }

        // Validate course ID
        if (!isValidObjectId(courseId)) {
            return sendResponse(res, 400, false, "Invalid course ID");
        }

        // Validate rating
        if (!Number.isInteger(Number(rating)) ||
            Number(rating) < 1 ||
            Number(rating) > 5) {
            return sendResponse(
                res,
                400,
                false,
                "Rating must be an integer between 1 and 5"
            );
        }

        // Validate review length
        if (review.trim().length < 5 || review.trim().length > 1000) {
            return sendResponse(
                res,
                400,
                false,
                "Review must be between 5 and 1000 characters"
            );
        }

        // Check course and enrollment
        const course = await Course.findOne({
            _id: courseId,
            studentsEnrolled: userId,
        });

        if (!course) {
            return sendResponse(
                res,
                403,
                false,
                "You must be enrolled in this course to review it"
            );
        }

        // Prevent duplicate reviews
        const existingReview = await RatingAndReview.findOne({
            course: courseId,
            user: userId,
        });

        if (existingReview) {
            return sendResponse(
                res,
                409,
                false,
                "You have already reviewed this course. Please update your review instead."
            );
        }

        // Create review
        const ratingReview = await RatingAndReview.create({
            user: userId,
            course: courseId,
            rating: Number(rating),
            review: review.trim(),
        });

        // Link review to course
        await Course.findByIdAndUpdate(
            courseId,
            {
                $addToSet: {
                    ratingAndReviews: ratingReview._id,
                },
            }
        );

        return sendResponse(
            res,
            201,
            true,
            "Rating and review created successfully",
            ratingReview
        );

    } catch (error) {
        console.error("Create Rating Error:", error);

        if (error.code === 11000) {
            return sendResponse(
                res,
                409,
                false,
                "You have already reviewed this course"
            );
        }

        return sendResponse(
            res,
            500,
            false,
            "Internal server error while creating review"
        );
    }
};


// ================= Update Rating =================

exports.updateRating = async (req, res) => {
    try {
        const { rating, review } = req.body;
        const { reviewId } = req.params;
        const userId = req.user.id;

        if (!isValidObjectId(reviewId)) {
            return sendResponse(res, 400, false, "Invalid review ID");
        }

        if (rating === undefined || !review?.trim()) {
            return sendResponse(
                res,
                400,
                false,
                "Rating and review are required"
            );
        }

        if (!Number.isInteger(Number(rating)) ||
            Number(rating) < 1 ||
            Number(rating) > 5) {
            return sendResponse(
                res,
                400,
                false,
                "Rating must be between 1 and 5"
            );
        }

        if (review.trim().length < 5 || review.trim().length > 1000) {
            return sendResponse(
                res,
                400,
                false,
                "Review must be between 5 and 1000 characters"
            );
        }

        // Only the review owner can update it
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
        console.error("Update Rating Error:", error);

        return sendResponse(
            res,
            500,
            false,
            "Internal server error while updating review"
        );
    }
};


// ================= Delete Rating =================

exports.deleteRating = async (req, res) => {
    try {
        const { reviewId } = req.params;
        const userId = req.user.id;

        if (!isValidObjectId(reviewId)) {
            return sendResponse(res, 400, false, "Invalid review ID");
        }

        // Only owner can delete review
        const deletedReview = await RatingAndReview.findOneAndDelete({
            _id: reviewId,
            user: userId,
        });

        if (!deletedReview) {
            return sendResponse(
                res,
                404,
                false,
                "Review not found or you are not authorized to delete it"
            );
        }

        // Remove review reference from course
        await Course.findByIdAndUpdate(
            deletedReview.course,
            {
                $pull: {
                    ratingAndReviews: deletedReview._id,
                },
            }
        );

        return sendResponse(
            res,
            200,
            true,
            "Review deleted successfully"
        );

    } catch (error) {
        console.error("Delete Rating Error:", error);

        return sendResponse(
            res,
            500,
            false,
            "Internal server error while deleting review"
        );
    }
};


// ================= Get Average Rating =================

exports.getAverageRating = async (req, res) => {
    try {
        const { courseId } = req.params;

        if (!isValidObjectId(courseId)) {
            return sendResponse(res, 400, false, "Invalid course ID");
        }

        const result = await RatingAndReview.aggregate([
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

        const statistics = result[0] || {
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
                    statistics.averageRating.toFixed(2)
                ),
                totalReviews: statistics.totalReviews,
                highestRating: statistics.highestRating,
                lowestRating: statistics.lowestRating,
            }
        );

    } catch (error) {
        console.error("Average Rating Error:", error);

        return sendResponse(
            res,
            500,
            false,
            "Error fetching rating statistics"
        );
    }
};


// ================= Get Rating Distribution =================

exports.getRatingDistribution = async (req, res) => {
    try {
        const { courseId } = req.params;

        if (!isValidObjectId(courseId)) {
            return sendResponse(res, 400, false, "Invalid course ID");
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
            {
                $sort: { _id: -1 },
            },
        ]);

        const ratings = {
            5: 0,
            4: 0,
            3: 0,
            2: 0,
            1: 0,
        };

        distribution.forEach((item) => {
            ratings[item._id] = item.count;
        });

        return sendResponse(
            res,
            200,
            true,
            "Rating distribution fetched successfully",
            ratings
        );

    } catch (error) {
        console.error("Rating Distribution Error:", error);

        return sendResponse(
            res,
            500,
            false,
            "Error fetching rating distribution"
        );
    }
};


// ================= Get All Reviews =================

exports.getAllRatingReview = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 10,
            sort = "newest",
            courseId,
            rating,
        } = req.query;

        const pageNumber = Math.max(1, parseInt(page, 10) || 1);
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

        if (rating !== undefined) {
            const ratingNumber = Number(rating);

            if (!Number.isInteger(ratingNumber) ||
                ratingNumber < 1 ||
                ratingNumber > 5) {
                return sendResponse(
                    res,
                    400,
                    false,
                    "Rating must be between 1 and 5"
                );
            }

            filter.rating = ratingNumber;
        }

        const totalReviews = await RatingAndReview.countDocuments(filter);

        const reviews = await RatingAndReview.find(filter)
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
            .lean();

        return res.status(200).json({
            success: true,
            message: "Reviews fetched successfully",
            data: reviews,
            pagination: {
                currentPage: pageNumber,
                totalPages: Math.ceil(totalReviews / limitNumber),
                totalReviews,
                limit: limitNumber,
                hasNextPage:
                    pageNumber < Math.ceil(totalReviews / limitNumber),
                hasPreviousPage: pageNumber > 1,
            },
        });

    } catch (error) {
        console.error("Get All Reviews Error:", error);

        return sendResponse(
            res,
            500,
            false,
            "Error fetching reviews"
        );
    }
};


// ================= Get Single Review =================

exports.getSingleRatingReview = async (req, res) => {
    try {
        const { reviewId } = req.params;

        if (!isValidObjectId(reviewId)) {
            return sendResponse(res, 400, false, "Invalid review ID");
        }

        const review = await RatingAndReview.findById(reviewId)
            .populate("user", "firstName lastName image")
            .populate("course", "courseName")
            .lean();

        if (!review) {
            return sendResponse(res, 404, false, "Review not found");
        }

        return sendResponse(
            res,
            200,
            true,
            "Review fetched successfully",
            review
        );

    } catch (error) {
        console.error("Get Single Review Error:", error);

        return sendResponse(
            res,
            500,
            false,
            "Error fetching review"
        );
    }
};
