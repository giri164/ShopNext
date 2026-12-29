# 🛍️ ShopNest – Modern MERN Stack E-Commerce Platform

**ShopNest** is a modern, full-featured e-commerce web application built using the MERN stack. It provides a seamless online shopping experience with secure authentication, product discovery, shopping cart management, wishlist, order tracking, payment integration, and a powerful admin dashboard.

The platform is designed with a responsive user interface, secure backend APIs, and scalable architecture to support a complete online shopping experience.

## ✨ Key Features

### 🛒 Customer Features
- User registration and secure login.
- Google OAuth authentication.
- Email OTP verification.
- Forgot password and password recovery.
- Browse products by categories.
- Product search and filtering.
- Product details and customer reviews.
- Shopping cart management.
- Wishlist functionality.
- Product comparison.
- Recently viewed products.
- Coupon and discount management.
- Pincode-based delivery availability.
- Multiple delivery options.
- Order placement and order tracking.
- Order history and invoice generation.
- User account and profile management.

### 💳 Payment Integration
- Razorpay payment gateway integration.
- Online payment processing.
- Cash on Delivery (COD).
- Payment verification.
- Configurable test and live payment modes.

### 👨‍💼 Admin Dashboard
- Admin authentication and role-based access.
- Dashboard overview.
- Product management.
- Inventory management.
- Order management.
- Customer management.
- Coupon management.
- Customer messages and inbox.
- Subscriber management.

### 🔐 Security & Performance
- JWT-based authentication.
- Password hashing using bcrypt.
- Protected API routes.
- Input sanitization.
- API rate limiting.
- Secure HTTP headers using Helmet.
- CORS configuration.
- MongoDB database integration.
- Automatic expired-order management.
- Compressed API responses.

## 🧰 Technology Stack

| Category | Technologies |
|---|---|
| Frontend | React.js, JavaScript |
| Styling | Tailwind CSS |
| Build Tool | Vite |
| Routing | React Router |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| Authentication | JWT, Google OAuth, bcrypt |
| Payment Gateway | Razorpay |
| API Requests | Axios |
| Icons | Lucide React |
| Email Services | Nodemailer, Brevo |
| Version Control | Git, GitHub |
| Backend Hosting | Render |
| Frontend Hosting | Vercel |

## 📁 Project Structure

```text
ShopNest/
│
├── client/
│   ├── public/
│   │   ├── icons/
│   │   └── shopnest-products/
│   │
│   ├── src/
│   │   ├── api/
│   │   ├── components/
│   │   ├── context/
│   │   ├── hooks/
│   │   ├── pages/
│   │   ├── utils/
│   │   └── App.jsx
│   │
│   ├── package.json
│   └── vite.config.js
│
├── server/
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── services/
│   ├── jobs/
│   ├── seed/
│   ├── scripts/
│   ├── test/
│   ├── utils/
│   ├── server.js
│   ├── package.json
│   └── .env.example
│
└── README.md
```

## ⚙️ Installation and Setup

### 1. Clone the Repository

```bash
git clone https://github.com/giri164/mern-shop.git
```

```bash
cd mern-shop
```

### 2. Install Backend Dependencies

```bash
cd server
npm install
```

### 3. Configure Backend Environment Variables

Create a `.env` file inside the `server` folder.

Use `.env.example` as your reference.

Configure the following variables:

```env
PORT=5000
NODE_ENV=development

CLIENT_URL=http://localhost:5173,http://localhost:5174

MONGO_URI=your_mongodb_connection_string

JWT_SECRET=your_jwt_secret
OTP_SECRET=your_otp_secret

GOOGLE_CLIENT_ID=your_google_client_id

RAZORPAY_MODE=test
RAZORPAY_KEY_ID=your_razorpay_key_id
RAZORPAY_KEY_SECRET=your_razorpay_key_secret

EMAIL_PROVIDER=smtp
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email
SMTP_PASS=your_gmail_app_password

EMAIL_FROM=ShopNest <your_email>
```

Add the remaining optional settings from `.env.example` when needed.

**Important:** Never upload your `.env` file, database credentials, JWT secrets, or Razorpay secret key to GitHub.

### 4. Start the Backend Server

```bash
npm run dev
```

Backend runs at:

```text
http://localhost:5000
```

API health check:

```text
http://localhost:5000/api/health
```

### 5. Install Frontend Dependencies

Open another terminal:

```bash
cd client
npm install
```

### 6. Configure Frontend Environment

Create `.env` inside the `client` folder:

```env
VITE_API_URL=http://localhost:5000/api
VITE_GOOGLE_CLIENT_ID=your_google_client_id
```

### 7. Start the Frontend

```bash
npm run dev
```

Frontend runs at:

```text
http://localhost:5173
```

## 🚀 Deployment

ShopNest is configured for deployment using separate frontend and backend hosting services.

| Component | Hosting Platform |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| Database | MongoDB Atlas |
| Payments | Razorpay |

### Frontend Deployment – Vercel

1. Import your GitHub repository into Vercel.
2. Set the Root Directory to `client`.
3. Configure the build command as `npm run build`.
4. Set the output directory to `dist`.
5. Add the production environment variable:

```env
VITE_API_URL=https://your-render-backend.onrender.com/api
```

6. Deploy the application.

### Backend Deployment – Render

1. Connect your GitHub repository to Render.
2. Select Web Service.
3. Set the Root Directory to `server`.
4. Build Command:

```bash
npm install
```

5. Start Command:

```bash
npm start
```

6. Configure the required environment variables from `.env.example`.
7. Set `NODE_ENV=production`.
8. Add your deployed Vercel URL to `CLIENT_URL`.
9. Deploy the backend.

### Razorpay Configuration

To enable online payments:

- Create and activate a Razorpay account.
- Obtain API Key ID and Key Secret.
- Configure the credentials in the backend environment variables.
- Use test mode during development.
- Configure live credentials only after completing the required payment gateway verification and production checks.

**Never expose Razorpay Key Secret in frontend code or GitHub.**

## 🧪 Testing

Run backend tests:

```bash
cd server
npm test
```

Run the stock concurrency test:

```bash
npm run race-test
```

Run frontend linting:

```bash
cd client
npm run lint
```

Build the frontend:

```bash
npm run build
```

## 🔗 Project Links

- **GitHub Repository:** https://github.com/giri164/mern-shop

## 🎯 Project Objective

The main objective of ShopNest is to develop a complete e-commerce platform that demonstrates practical full-stack development skills, including frontend development, backend API design, database management, authentication, payment integration, security, and cloud deployment.

## 👨‍💻 Developer

**Giri Venkateswara Rao**

- GitHub: [@giri164](https://github.com/giri164)

---

⭐ If you like this project, consider giving it a star!

**Built with ❤️ using the MERN Stack.**
