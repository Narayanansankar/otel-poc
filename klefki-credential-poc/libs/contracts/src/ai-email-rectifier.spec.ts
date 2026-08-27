import { rectifyEmail, rectifyStudentRecords } from './ai-email-rectifier';

describe('ai-email-rectifier', () => {
  it('rectifies common gmail typos', () => {
    expect(rectifyEmail('student@gamil.com').rectifiedEmail).toBe('student@gmail.com');
    expect(rectifyEmail('student@gmial.com').rectifiedEmail).toBe('student@gmail.com');
    expect(rectifyEmail('student@gmaill.com').rectifiedEmail).toBe('student@gmail.com');
    expect(rectifyEmail('student@gmai.com').rectifiedEmail).toBe('student@gmail.com');
    expect(rectifyEmail('student@gmail.cmo').rectifiedEmail).toBe('student@gmail.com');
    expect(rectifyEmail('student@gmail.con').rectifiedEmail).toBe('student@gmail.com');
  });

  it('rectifies common yahoo typos', () => {
    expect(rectifyEmail('user@yhoo.com').rectifiedEmail).toBe('user@yahoo.com');
    expect(rectifyEmail('user@yaho.com').rectifiedEmail).toBe('user@yahoo.com');
    expect(rectifyEmail('user@yahooo.com').rectifiedEmail).toBe('user@yahoo.com');
  });

  it('rectifies outlook and hotmail typos', () => {
    expect(rectifyEmail('student@outlok.com').rectifiedEmail).toBe('student@outlook.com');
    expect(rectifyEmail('student@hotmial.com').rectifiedEmail).toBe('student@hotmail.com');
    expect(rectifyEmail('student@hotmial.cmo').rectifiedEmail).toBe('student@hotmail.com');
  });

  it('preserves valid canonical emails without false positives', () => {
    const valid = rectifyEmail('alice@gmail.com');
    expect(valid.rectifiedEmail).toBe('alice@gmail.com');
    expect(valid.isRectified).toBe(false);
    expect(valid.confidence).toBe(1.0);
  });

  it('preserves university and custom domains', () => {
    const uni = rectifyEmail('john.doe@mit.edu');
    expect(uni.rectifiedEmail).toBe('john.doe@mit.edu');
    expect(uni.isRectified).toBe(false);
  });

  it('rectifies student batch records', () => {
    const batch = rectifyStudentRecords([
      { studentName: 'Alice', emailAddress: 'alice@gamil.com', dept: 'CS', age: 21 },
      { studentName: 'Bob', emailAddress: 'bob@yhoo.com', dept: 'EE', age: 22 },
      { studentName: 'Charlie', emailAddress: 'charlie@gmail.com', dept: 'Mech', age: 20 },
    ]);

    expect(batch).toHaveLength(3);
    expect(batch[0]!.rectifiedEmail).toBe('alice@gmail.com');
    expect(batch[0]!.isRectified).toBe(true);
    expect(batch[1]!.rectifiedEmail).toBe('bob@yahoo.com');
    expect(batch[1]!.isRectified).toBe(true);
    expect(batch[2]!.rectifiedEmail).toBe('charlie@gmail.com');
    expect(batch[2]!.isRectified).toBe(false);
  });
});
