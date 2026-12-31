import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { config } from '../src/config/env';

const prisma = new PrismaClient({
  datasources: { db: { url: config.databaseUrl } },
});

const books = [
  { title: 'Introduction to Algorithms', author: 'Thomas H. Cormen', isbn: '9780262046305', department: 'CSE', publisher: 'MIT Press', edition: '4th', description: 'Comprehensive algorithms reference used across CSE core courses.' },
  { title: 'Computer Networking: A Top-Down Approach', author: 'James F. Kurose', isbn: '9780136629222', department: 'CSE', publisher: 'Pearson', edition: '8th', description: 'Layered networking fundamentals with modern case studies.' },
  { title: 'Operating System Concepts', author: 'Abraham Silberschatz', isbn: '9781119800361', department: 'CSE', publisher: 'Wiley', edition: '10th', description: 'Processes, scheduling, memory, and file systems.' },
  { title: 'Digital Signal Processing', author: 'John G. Proakis', isbn: '9780131873742', department: 'ECE', publisher: 'Pearson', edition: '4th', description: 'Discrete-time signals, transforms and filter design.' },
  { title: 'Microelectronic Circuits', author: 'Adel S. Sedra', isbn: '9780190853464', department: 'ECE', publisher: 'Oxford University Press', edition: '8th', description: 'Analog electronics, op-amps, and transistor circuits.' },
  { title: 'Fundamentals of Electric Circuits', author: 'Charles K. Alexander', isbn: '9781260228885', department: 'EEE', publisher: 'McGraw-Hill', edition: '7th', description: 'Circuit analysis, AC/DC steady state, and transients.' },
  { title: 'Mechanics of Materials', author: 'Russell C. Hibbeler', isbn: '9780137989301', department: 'MECH', publisher: 'Pearson', edition: '11th', description: 'Stress, strain, torsion, bending and buckling.' },
  { title: 'Thermodynamics: An Engineering Approach', author: 'Yunus A. Cengel', isbn: '9781260722157', department: 'MECH', publisher: 'McGraw-Hill', edition: '10th', description: 'Energy systems, entropy, and power cycles.' },
  { title: 'Structural Analysis', author: 'R. C. Hibbeler', isbn: '9780138187980', department: 'CIVIL', publisher: 'Pearson', edition: '10th', description: 'Analysis of determinate and indeterminate structures.' },
  { title: 'Database System Concepts', author: 'Abraham Silberschatz', isbn: '9781260565935', department: 'CSE', publisher: 'McGraw-Hill', edition: '7th', description: 'Relational model, SQL, transactions and concurrency.' },
];

async function main() {
  const passwordHash = await bcrypt.hash('Password123!', 10);

  const staff = await prisma.user.upsert({
    where: { email: 'librarian@vitstudent.ac.in' },
    update: {},
    create: {
      name: 'Central Library Admin',
      regNo: 'STAFF0001',
      email: 'librarian@vitstudent.ac.in',
      passwordHash,
      role: 'staff',
    },
  });
  console.log('Staff:', staff.email);

  await prisma.user.upsert({
    where: { email: 'aarav@vitstudent.ac.in' },
    update: {},
    create: { name: 'Aarav Sharma', regNo: '26BIT0233', email: 'aarav@vitstudent.ac.in', passwordHash, role: 'student' },
  });
  await prisma.user.upsert({
    where: { email: 'diya@vitstudent.ac.in' },
    update: {},
    create: { name: 'Diya Patel', regNo: '26BCE1042', email: 'diya@vitstudent.ac.in', passwordHash, role: 'student' },
  });
  console.log('Students seeded');

  let copyIndex = 0;
  for (const b of books) {
    const book = await prisma.book.upsert({
      where: { isbn: b.isbn },
      update: {},
      create: b,
    });
    const existingCopies = await prisma.bookCopy.count({ where: { bookId: book.id } });
    const toAdd = Math.max(0, 3 - existingCopies);
    for (let i = 0; i < toAdd; i++) {
      copyIndex += 1;
      await prisma.bookCopy.create({
        data: {
          bookId: book.id,
          barcode: `BS-${String(copyIndex).padStart(4, '0')}`,
          shelfLocation: `Shelf-${String.fromCharCode(65 + (copyIndex % 6))}${(copyIndex % 9) + 1}`,
          status: 'available',
        },
      });
    }
    console.log(`Seeded: ${book.title} (${Math.max(existingCopies, 3)} copies)`);
  }

  console.log('Seed complete. Password for all seeded accounts: Password123!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
