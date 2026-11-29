import { join } from 'node:path';
import { count, fromCsv, sum } from '@hazeljs/frame';
import { runNotebook, type NotebookCell } from './notebook';

const REVIEW_THRESHOLD = 75;
const REVIEW_LIMIT = 10;

async function main(): Promise<void> {
  const students = fromCsv(join(__dirname, '../fixtures/students.csv'), {
    schema: {
      studentId: 'number',
      name: 'string',
      className: 'string',
      examScore: 'number',
    },
  });

  const roster = students.sortBy('studentId');

  const cells: NotebookCell[] = [
    {
      title: 'First 5 students by ID',
      run: () => roster.head(5).toRows(),
    },
    {
      title: 'Last 5 students by ID',
      run: () => roster.tail(5).toRows(),
    },
    {
      title: 'Top 3 exam scores',
      run: () =>
        students
          .sortBy('examScore', 'desc')
          .thenBy('studentId', 'asc')
          .head(3)
          .select('name', 'className', 'examScore')
          .toRows(),
    },
    {
      title: 'Exam results by class',
      run: async () => {
        const classTotals = await students
          .groupBy('className')
          .aggregate({ studentCount: count(), totalScore: sum('examScore') })
          .sortBy('className')
          .toRows();

        return classTotals.map(({ className, studentCount, totalScore }) => ({
          className,
          studentCount: Number(studentCount),
          averageScore: totalScore === null ? null : Number(totalScore) / Number(studentCount),
        }));
      },
    },
    {
      title: `Up to ${REVIEW_LIMIT} lowest scores below ${REVIEW_THRESHOLD}`,
      run: () =>
        students
          .filter('examScore', 'lt', REVIEW_THRESHOLD)
          .sortBy('examScore')
          .thenBy('studentId')
          .head(REVIEW_LIMIT)
          .select('name', 'className', 'examScore')
          .toRows(),
    },
  ];

  await runNotebook(cells, process.argv.includes('--interactive'));
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
