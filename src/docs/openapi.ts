export const swaggerSpec = {
  openapi: '3.0.0',
  info: {
    title: 'BookStack API',
    version: '1.0.0',
    description:
      "Library management API for VIT Vellore's Central Library. Manage the book catalogue, physical copies, borrowing, returns, renewals and fines. Auth via JWT Bearer tokens obtained from `/api/v1/auth/login` or `/api/v1/auth/register`.",
    contact: { name: 'BookStack', url: 'https://github.com/bookstack' },
  },
  servers: [{ url: '/', description: 'Current server' }],
  tags: [
    { name: 'Auth', description: 'Registration, login and profile' },
    { name: 'Books', description: 'Catalogue of titles and their physical copies' },
    { name: 'Loans', description: 'Borrowing, returning, renewing and fines' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          error: { type: 'string' },
          code: { type: 'string' },
          details: {},
        },
        required: ['error', 'code'],
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          regNo: { type: 'string', example: '26BIT0233' },
          email: { type: 'string', format: 'email' },
          role: { type: 'string', enum: ['student', 'staff'] },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      Book: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          author: { type: 'string' },
          isbn: { type: 'string' },
          department: { type: 'string' },
          publisher: { type: 'string', nullable: true },
          edition: { type: 'string', nullable: true },
          description: { type: 'string', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
          totalCopies: { type: 'integer' },
          availableCopies: { type: 'integer' },
        },
      },
      BookCopy: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          bookId: { type: 'string' },
          barcode: { type: 'string' },
          shelfLocation: { type: 'string', nullable: true },
          status: { type: 'string', enum: ['available', 'borrowed', 'lost', 'maintenance'] },
        },
      },
      Loan: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          userId: { type: 'string' },
          copyId: { type: 'string' },
          borrowedAt: { type: 'string', format: 'date-time' },
          dueAt: { type: 'string', format: 'date-time' },
          returnedAt: { type: 'string', format: 'date-time', nullable: true },
          renewCount: { type: 'integer' },
          fineAmount: { type: 'number' },
          status: { type: 'string', enum: ['active', 'returned', 'overdue'] },
        },
      },
      RegisterInput: {
        type: 'object',
        required: ['name', 'regNo', 'email', 'password'],
        properties: {
          name: { type: 'string', example: 'Aarav Sharma' },
          regNo: { type: 'string', example: '26BIT0233' },
          email: { type: 'string', format: 'email', example: 'aarav@vitstudent.ac.in' },
          password: { type: 'string', minLength: 8, example: 'StrongPass123' },
        },
      },
      LoginInput: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string' },
        },
      },
      BookInput: {
        type: 'object',
        required: ['title', 'author', 'isbn', 'department'],
        properties: {
          title: { type: 'string' },
          author: { type: 'string' },
          isbn: { type: 'string' },
          department: { type: 'string' },
          publisher: { type: 'string' },
          edition: { type: 'string' },
          description: { type: 'string' },
        },
      },
      CopyInput: {
        type: 'object',
        required: ['barcode'],
        properties: {
          barcode: { type: 'string' },
          shelfLocation: { type: 'string' },
        },
      },
      CopyUpdateInput: {
        type: 'object',
        required: ['status'],
        properties: {
          status: { type: 'string', enum: ['available', 'borrowed', 'lost', 'maintenance'] },
          shelfLocation: { type: 'string' },
        },
      },
      BorrowInput: {
        type: 'object',
        required: ['bookId'],
        properties: { bookId: { type: 'string' } },
      },
    },
  },
  paths: {
    '/api/v1/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Register a new user (always student role)',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/RegisterInput' } } },
        },
        responses: {
          201: { description: 'Registered' },
          400: { description: 'Validation error', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
          409: { description: 'Email or regNo already in use' },
        },
      },
    },
    '/api/v1/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Login and receive a JWT',
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/LoginInput' } } },
        },
        responses: {
          200: { description: 'Logged in' },
          401: { description: 'Invalid credentials' },
        },
      },
    },
    '/api/v1/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Get the current user profile',
        security: [{ bearerAuth: [] }],
        responses: {
          200: { description: 'Current user' },
          401: { description: 'Not authenticated' },
        },
      },
    },
    '/api/v1/books': {
      get: {
        tags: ['Books'],
        summary: 'Search / list books (public)',
        parameters: [
          { name: 'search', in: 'query', schema: { type: 'string' }, description: 'Matches title, author or ISBN' },
          { name: 'department', in: 'query', schema: { type: 'string' } },
          { name: 'availableOnly', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 10, maximum: 100 } },
        ],
        responses: { 200: { description: 'Paginated book list with copy counts' } },
      },
      post: {
        tags: ['Books'],
        summary: 'Create a book (staff only)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/BookInput' } } },
        },
        responses: {
          201: { description: 'Created' },
          403: { description: 'Student attempting a staff action' },
          409: { description: 'ISBN already exists' },
        },
      },
    },
    '/api/v1/books/{id}': {
      get: {
        tags: ['Books'],
        summary: 'Book details with physical copies',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Book detail' },
          404: { description: 'Book not found' },
        },
      },
      patch: {
        tags: ['Books'],
        summary: 'Update a book (staff only)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          content: { 'application/json': { schema: { $ref: '#/components/schemas/BookInput' } } },
        },
        responses: {
          200: { description: 'Updated' },
          403: { description: 'Forbidden' },
          404: { description: 'Book not found' },
        },
      },
      delete: {
        tags: ['Books'],
        summary: 'Delete a book (staff only; blocked if active loans exist)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          204: { description: 'Deleted' },
          403: { description: 'Forbidden' },
          409: { description: 'Active loans exist' },
        },
      },
    },
    '/api/v1/books/{id}/copies': {
      post: {
        tags: ['Books'],
        summary: 'Add a physical copy (staff only)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/CopyInput' } } },
        },
        responses: {
          201: { description: 'Copy created' },
          409: { description: 'Barcode already exists' },
        },
      },
    },
    '/api/v1/copies/{copyId}': {
      patch: {
        tags: ['Books'],
        summary: 'Update copy status (staff only)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'copyId', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/CopyUpdateInput' } } },
        },
        responses: {
          200: { description: 'Updated' },
          409: { description: 'Copy is on an active loan' },
        },
      },
    },
    '/api/v1/loans/borrow': {
      post: {
        tags: ['Loans'],
        summary: 'Borrow a book (picks an available copy atomically)',
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/BorrowInput' } } },
        },
        responses: {
          201: { description: 'Loan created' },
          404: { description: 'Book not found' },
          409: { description: 'No copies available or max loans reached' },
        },
      },
    },
    '/api/v1/loans/{loanId}/return': {
      post: {
        tags: ['Loans'],
        summary: 'Return a loan and compute any fine',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'loanId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Returned' },
          403: { description: 'Not your loan' },
          404: { description: 'Loan not found' },
          409: { description: 'Already returned' },
        },
      },
    },
    '/api/v1/loans/{loanId}/renew': {
      post: {
        tags: ['Loans'],
        summary: 'Renew a loan (once per loan, not overdue)',
        security: [{ bearerAuth: [] }],
        parameters: [{ name: 'loanId', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Renewed' },
          409: { description: 'Already renewed once, overdue, or returned' },
        },
      },
    },
    '/api/v1/loans/me': {
      get: {
        tags: ['Loans'],
        summary: 'My loans (optionally filter by status)',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'status',
            in: 'query',
            schema: { type: 'string', enum: ['active', 'returned', 'overdue'] },
          },
        ],
        responses: { 200: { description: 'List of loans' } },
      },
    },
    '/api/v1/loans': {
      get: {
        tags: ['Loans'],
        summary: 'All loans (staff only; supports overdue=true)',
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: 'status',
            in: 'query',
            schema: { type: 'string', enum: ['active', 'returned', 'overdue'] },
          },
          { name: 'overdue', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
        ],
        responses: {
          200: { description: 'Paginated loans' },
          403: { description: 'Student attempting a staff route' },
        },
      },
    },
  },
} as const;
