import SwiftUI
import WidgetKit

struct Entry: TimelineEntry {
  let date: Date
  let snapshot: Snapshot?
}

struct Provider: TimelineProvider {
  func placeholder(in context: Context) -> Entry {
    Entry(date: Date(), snapshot: .preview)
  }

  func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) {
    let now = Date()
    completion(Entry(date: now, snapshot: context.isPreview ? .preview : Snapshot.load()?.asOf(now)))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
    let now = Date()
    let stored = Snapshot.load()
    let midnight = Calendar.current.startOfDay(for: Calendar.current.date(byAdding: .day, value: 1, to: now) ?? now)
    let entries = [
      Entry(date: now, snapshot: stored?.asOf(now)),
      Entry(date: midnight, snapshot: stored?.asOf(midnight)),
    ]
    completion(Timeline(entries: entries, policy: .after(midnight)))
  }
}

// MARK: - Pieces

struct StreakLabel: View {
  let count: Int
  var body: some View {
    HStack(spacing: 3) {
      Image(systemName: "flame.fill").foregroundStyle(count > 0 ? Color("$accent") : Color("inkSoft"))
      Text("\(count)").font(.system(.headline, design: .rounded)).foregroundStyle(Color("ink"))
    }
  }
}

struct GroupBar: View {
  let group: Snapshot.Group
  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      HStack {
        Text(group.name).font(.caption.weight(.semibold)).foregroundStyle(Color("ink")).lineLimit(1)
        Spacer(minLength: 4)
        Text("\(group.read)/\(group.total)").font(.caption2.monospacedDigit()).foregroundStyle(Color("inkSoft"))
      }
      GeometryReader { geo in
        ZStack(alignment: .leading) {
          Capsule().fill(Color("track"))
          Capsule()
            .fill(group.read == group.total && group.total > 0 ? Color("done") : Color("$accent"))
            .frame(width: group.total == 0 ? 0 : geo.size.width * CGFloat(group.read) / CGFloat(group.total))
        }
      }
      .frame(height: 6)
    }
  }
}

struct StatusLine: View {
  let checkedIn: Bool
  var body: some View {
    HStack(spacing: 4) {
      Image(systemName: checkedIn ? "checkmark.circle.fill" : "book")
      Text(checkedIn ? "Read today" : "Check in")
    }
    .font(.caption.weight(.semibold))
    .foregroundStyle(checkedIn ? Color("done") : Color("$accent"))
  }
}

struct SetupView: View {
  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      Image(systemName: "flame.fill").foregroundStyle(Color("$accent"))
      Text("Open Lamplight to start your streak").font(.caption).foregroundStyle(Color("ink"))
    }
  }
}

// MARK: - Families

struct SmallView: View {
  let s: Snapshot
  var body: some View {
    VStack(alignment: .leading, spacing: 8) {
      HStack {
        Text("Lamplight").font(.caption2.weight(.bold)).foregroundStyle(Color("inkSoft"))
        Spacer()
        StreakLabel(count: s.myStreak)
      }
      Spacer(minLength: 0)
      if let g = s.groups.first {
        Text(g.name).font(.caption2).foregroundStyle(Color("inkSoft")).lineLimit(1)
        Text("\(g.read) of \(g.total) read").font(.headline).foregroundStyle(Color("ink"))
      } else {
        Text("Day \(max(s.myStreak, s.checkedIn ? 1 : 0))").font(.headline).foregroundStyle(Color("ink"))
      }
      StatusLine(checkedIn: s.checkedIn)
    }
  }
}

struct MediumView: View {
  let s: Snapshot
  var body: some View {
    HStack(alignment: .top, spacing: 14) {
      VStack(alignment: .leading, spacing: 6) {
        StreakLabel(count: s.myStreak)
        Text(s.checkedIn ? "You read today" : "Today’s reading").font(.subheadline.weight(.semibold)).foregroundStyle(Color("ink"))
        Spacer(minLength: 0)
        if let latest = s.latest {
          Text("\(latest.name) read \(latest.passage ?? "today")").font(.caption2).foregroundStyle(Color("inkSoft")).lineLimit(2)
        }
        StatusLine(checkedIn: s.checkedIn)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      VStack(alignment: .leading, spacing: 10) {
        if s.groups.isEmpty {
          Text("Start or join a group in the app").font(.caption).foregroundStyle(Color("inkSoft"))
        } else {
          ForEach(Array(s.groups.prefix(3)), id: \.self) { GroupBar(group: $0) }
        }
        Spacer(minLength: 0)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
    }
  }
}

struct CircularView: View {
  let s: Snapshot
  var body: some View {
    ZStack {
      AccessoryWidgetBackground()
      VStack(spacing: 0) {
        Image(systemName: s.checkedIn ? "checkmark" : "flame.fill").font(.caption)
        Text("\(s.myStreak)").font(.system(.title3, design: .rounded).weight(.bold))
      }
    }
  }
}

struct RectangularView: View {
  let s: Snapshot
  var body: some View {
    VStack(alignment: .leading, spacing: 2) {
      HStack(spacing: 4) {
        Image(systemName: "flame.fill")
        Text("\(s.myStreak)-day streak").font(.headline)
      }
      if let g = s.groups.first {
        Text("\(g.name): \(g.read)/\(g.total) read").font(.caption).lineLimit(1)
      }
      Text(s.checkedIn ? "You read today" : "Tap to check in").font(.caption2)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
  }
}

struct WidgetView: View {
  @Environment(\.widgetFamily) var family
  let entry: Entry

  var body: some View {
    Group {
      if let s = entry.snapshot {
        switch family {
        case .systemMedium: MediumView(s: s)
        case .accessoryCircular: CircularView(s: s)
        case .accessoryRectangular: RectangularView(s: s)
        case .accessoryInline:
          Label(s.checkedIn ? "\(s.myStreak) days · read today" : "\(s.myStreak) days · check in", systemImage: "flame.fill")
        default: SmallView(s: s)
        }
      } else {
        SetupView()
      }
    }
    .widgetURL(URL(string: "lamplight://check-in"))
    .containerBackground(for: .widget) { Color("$widgetBackground") }
  }
}

@main
struct LamplightWidgets: Widget {
  let kind = "LamplightToday"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: Provider()) { entry in
      WidgetView(entry: entry)
    }
    .configurationDisplayName("Today")
    .description("Your streak and who in your groups has read today.")
    .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
  }
}
