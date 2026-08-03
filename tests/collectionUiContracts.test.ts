import fs from 'fs';
import path from 'path';

const source = (relativePath: string) => fs.readFileSync(path.join(process.cwd(), relativePath), 'utf8');

describe('Smart Collections UI contracts', () => {
  test('Home exposes accepted collections and a limited suggestion section', () => {
    const home = source('app/(tabs)/index.tsx');
    expect(home).toContain('Your collections');
    expect(home).toContain('Suggested for you');
    expect(home).toContain("filter(item => item.status === 'pending').slice(0, 2)");
    expect(home).toContain('Create collection');
    expect(home).toContain('Not now');
  });

  test('Inbox supports acceptance, collection changes, creation, and organizing later', () => {
    const inbox = source('app/(tabs)/inbox.tsx');
    expect(inbox).toContain('onAccept={() => acceptItem(item.id)}');
    expect(inbox).toContain('onChangeCollection');
    expect(inbox).toContain('onCreateCollection');
    expect(inbox).toContain('onOrganizeLater');
    expect(inbox).toContain('No matching collections');
  });

  test('Library provides collection, workflow, tag, source, date, and no-collection filters', () => {
    const library = source('app/(tabs)/library.tsx');
    for (const label of ['Collection', 'Workflow status', 'Tag', 'Source', 'Date added', 'No collection']) {
      expect(library).toContain(label);
    }
    expect(library).toContain('count={shots.filter');
  });

  test('Screenshot details distinguish collection, tags, and workflow status', () => {
    const detail = source('app/screenshot/[id].tsx');
    expect(detail).toContain('COLLECTION');
    expect(detail).toContain('InfoCard title="Tags"');
    expect(detail).toContain('ScreenshotStatusBadge');
    expect(detail).toContain('Use suggestion');
    expect(detail).toContain('Remove from collection');
  });

  test('management warns that deleting a collection preserves screenshot data', () => {
    const management = source('app/collections/index.tsx');
    expect(management).toContain('Only the collection will be deleted');
    expect(management).toContain('Screenshots, files, tags, reminders, favorites, and workflow statuses will stay');
    expect(management).toContain('accessibilityLabel');
    expect(management).toContain('useAppTheme');
  });

  test('primary app screens no longer expose fixed category controls', () => {
    const combined = [
      'app/(tabs)/index.tsx', 'app/(tabs)/inbox.tsx', 'app/(tabs)/library.tsx',
      'app/screenshot/[id].tsx', 'app/handle-share.tsx', 'components/ui.tsx',
    ].map(source).join('\n');
    expect(combined).not.toContain('CategoryChip');
    expect(combined).not.toContain('Suggested category');
    expect(combined).not.toContain('Choose category');
    expect(combined).not.toContain('Uncategorized');
  });
});
