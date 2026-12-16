import XLSX from 'xlsx-js-style';

export const downloadWorkbook = (
  workbook: XLSX.WorkBook,
  fileName: string,
  bookType: XLSX.BookType = 'xlsx',
) => {
  const arrayBuffer = XLSX.write(workbook, {
    bookType,
    type: 'array',
  });

  const blob = new Blob([arrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
};
