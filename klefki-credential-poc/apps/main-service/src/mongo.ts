export function mongoModuleOptions(): {
  uri: string;
  dbName: string;
  serverSelectionTimeoutMS: number;
  connectTimeoutMS?: number;
} {
  const uri = process.env.MONGO_URL ?? 'mongodb://127.0.0.1:27017';
  const dbName = process.env.MONGO_DB ?? 'klefki_otel_poc';
  return { uri, dbName, serverSelectionTimeoutMS: 4000, connectTimeoutMS: 4000 };
}
