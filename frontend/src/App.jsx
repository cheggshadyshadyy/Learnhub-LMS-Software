import { useCallback, useEffect, useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { useSelector } from "react-redux";
import { HiArrowNarrowUp } from "react-icons/hi";

// Pages
import Home from "./pages/Home";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import ForgotPassword from "./pages/ForgotPassword";
import UpdatePassword from "./pages/UpdatePassword";
import VerifyEmail from "./pages/VerifyEmail";
import About from "./pages/About";
import Contact from "./pages/Contact";
import PageNotFound from "./pages/PageNotFound";
import CourseDetails from "./pages/CourseDetails";
import Catalog from "./pages/Catalog";
import Dashboard from "./pages/Dashboard";
import ViewCourse from "./pages/ViewCourse";

// Common Components
import Navbar from "./components/common/Navbar";

// Authentication Components
import OpenRoute from "./components/core/Auth/OpenRoute";
import ProtectedRoute from "./components/core/Auth/ProtectedRoute";

// Dashboard Components
import MyProfile from "./components/core/Dashboard/MyProfile";
import Settings from "./components/core/Dashboard/Settings/Settings";
import MyCourses from "./components/core/Dashboard/MyCourses";
import EditCourse from "./components/core/Dashboard/EditCourse/EditCourse";
import Instructor from "./components/core/Dashboard/Instructor";
import Cart from "./components/core/Dashboard/Cart/Cart";
import EnrolledCourses from "./components/core/Dashboard/EnrolledCourses";
import AddCourse from "./components/core/Dashboard/AddCourse/AddCourse";

// Course Components
import VideoDetails from "./components/core/ViewCourse/VideoDetails";

// Constants
import { ACCOUNT_TYPE } from "./utils/constants";

function App() {
  const { user } = useSelector((state) => state.profile);
  const location = useLocation();

  const [showArrow, setShowArrow] = useState(false);

  // Scroll to top whenever the route changes
  useEffect(() => {
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }, [location.pathname]);

  // Handle scroll-to-top button visibility
  const handleScroll = useCallback(() => {
    setShowArrow(window.scrollY > 500);
  }, []);

  useEffect(() => {
    window.addEventListener("scroll", handleScroll, {
      passive: true,
    });

    // Initial visibility check
    handleScroll();

    return () => {
      window.removeEventListener("scroll", handleScroll);
    };
  }, [handleScroll]);

  // Scroll to top manually
  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  const isStudent = user?.accountType === ACCOUNT_TYPE.STUDENT;
  const isInstructor = user?.accountType === ACCOUNT_TYPE.INSTRUCTOR;

  return (
    <div className="w-screen min-h-screen bg-richblack-900 flex flex-col font-inter">
      <Navbar />

      {/* Scroll To Top Button */}
      <button
        type="button"
        onClick={scrollToTop}
        aria-label="Scroll to top"
        aria-hidden={!showArrow}
        tabIndex={showArrow ? 0 : -1}
        className={`
          bg-yellow-25
          hover:bg-yellow-50
          hover:scale-110
          p-3
          text-lg
          text-black
          rounded-2xl
          fixed
          right-3
          z-50
          duration-300
          ease-in-out
          transition-all
          ${
            showArrow
              ? "bottom-6 opacity-100"
              : "-bottom-24 opacity-0 pointer-events-none"
          }
        `}
      >
        <HiArrowNarrowUp aria-hidden="true" />
      </button>

      <Routes>
        {/* Public Routes */}
        <Route path="/" element={<Home />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/about" element={<About />} />
        <Route path="/catalog/:catalogName" element={<Catalog />} />
        <Route path="/courses/:courseId" element={<CourseDetails />} />

        {/* Authentication Routes */}
        <Route
          path="/signup"
          element={
            <OpenRoute>
              <Signup />
            </OpenRoute>
          }
        />

        <Route
          path="/login"
          element={
            <OpenRoute>
              <Login />
            </OpenRoute>
          }
        />

        <Route
          path="/forgot-password"
          element={
            <OpenRoute>
              <ForgotPassword />
            </OpenRoute>
          }
        />

        <Route
          path="/verify-email"
          element={
            <OpenRoute>
              <VerifyEmail />
            </OpenRoute>
          }
        />

        <Route
          path="/update-password/:id"
          element={
            <OpenRoute>
              <UpdatePassword />
            </OpenRoute>
          }
        />

        {/* Protected Dashboard Routes */}
        <Route
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        >
          {/* General Dashboard Routes */}
          <Route
            path="/dashboard/my-profile"
            element={<MyProfile />}
          />

          <Route
            path="/dashboard/settings"
            element={<Settings />}
          />

          {/* Student Routes */}
          {isStudent && (
            <>
              <Route
                path="/dashboard/cart"
                element={<Cart />}
              />

              <Route
                path="/dashboard/enrolled-courses"
                element={<EnrolledCourses />}
              />
            </>
          )}

          {/* Instructor Routes */}
          {isInstructor && (
            <>
              <Route
                path="/dashboard/instructor"
                element={<Instructor />}
              />

              <Route
                path="/dashboard/add-course"
                element={<AddCourse />}
              />

              <Route
                path="/dashboard/my-courses"
                element={<MyCourses />}
              />

              <Route
                path="/dashboard/edit-course/:courseId"
                element={<EditCourse />}
              />
            </>
          )}
        </Route>

        {/* Protected Course Viewing Routes */}
        <Route
          element={
            <ProtectedRoute>
              <ViewCourse />
            </ProtectedRoute>
          }
        >
          {isStudent && (
            <Route
              path="/view-course/:courseId/section/:sectionId/sub-section/:subSectionId"
              element={<VideoDetails />}
            />
          )}
        </Route>

        {/* 404 Route */}
        <Route
          path="*"
          element={<PageNotFound />}
        />
      </Routes>
    </div>
  );
}

export default App;
