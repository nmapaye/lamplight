import Foundation

/// What the app writes into the shared app group as JSON (see src/domain/widget.ts).
struct Snapshot: Codable {
  struct Group: Codable, Hashable {
    let name: String
    let read: Int
    /// Members, at least `read`; nil (JSON null) before the app has counted them.
    let total: Int?
    /// Days in a row everyone in the group read, as of the snapshot's day.
    let streak: Int
    /// First names of the newest readers today, newest first.
    let readers: [String]

    /// "7 of 300" once the count is known, else just the readers.
    var readOfTotal: String { total.map { "\(read) of \($0)" } ?? "\(read)" }
    var everyoneRead: Bool { (total ?? 0) > 0 && read >= (total ?? 0) }
    /// Share of the group that read today, 0 while the count is unknown.
    var share: Double { guard let t = total, t > 0 else { return 0 }; return min(1, Double(read) / Double(t)) }
  }

  struct Latest: Codable, Hashable {
    let name: String
    let passage: String?
    let group: String
  }

  let day: String
  let myName: String
  let checkedIn: Bool
  let myStreak: Int
  let groups: [Group]
  let latest: Latest?

  static let appGroup = "group.com.nmapaye.lamplight"

  static func load() -> Snapshot? {
    guard
      let defaults = UserDefaults(suiteName: appGroup),
      let json = defaults.string(forKey: "today"),
      let data = json.data(using: .utf8)
    else { return nil }
    return try? JSONDecoder().decode(Snapshot.self, from: data)
  }

  static func dayKey(_ date: Date) -> String {
    let parts = Calendar.current.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
  }

  /// The snapshot as it reads on `date`. A snapshot from yesterday keeps a streak that is
  /// still alive and starts today's counts at zero. A group streak is alive when everyone
  /// read yesterday.
  func asOf(_ date: Date) -> Snapshot {
    let today = Snapshot.dayKey(date)
    if day == today { return self }
    let yesterday = Snapshot.dayKey(Calendar.current.date(byAdding: .day, value: -1, to: date) ?? date)
    let streakAlive = day == yesterday && checkedIn
    return Snapshot(
      day: today,
      myName: myName,
      checkedIn: false,
      myStreak: streakAlive ? myStreak : 0,
      groups: groups.map {
        Group(name: $0.name, read: 0, total: $0.total, streak: day == yesterday && $0.everyoneRead ? $0.streak : 0, readers: [])
      },
      latest: nil
    )
  }

  static let preview = Snapshot(
    day: dayKey(Date()),
    myName: "Sam",
    checkedIn: false,
    myStreak: 12,
    groups: [
      Group(name: "Morning readers", read: 7, total: 12, streak: 4, readers: ["Ana", "Ben", "Cal"]),
      Group(name: "Family", read: 2, total: 5, streak: 0, readers: ["Mom", "Dee"]),
    ],
    latest: Latest(name: "Ana", passage: "John 3", group: "Morning readers")
  )
}
