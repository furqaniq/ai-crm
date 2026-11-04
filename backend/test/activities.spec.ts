import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { runMigrations } from '../src/db/migrate';
import { runSeed } from '../src/db/seed';

interface Activity {
  id: string;
  type: string;
  subject: string;
  notes: string | null;
  due_at: string | null;
  completed_at: string | null;
  recurrence: string | null;
  owner_id: string | null;
  related_type: string;
  related_id: string;
  owner: { id: string; name: string } | null;
}

describe('activities', () => {
  let app: INestApplication;
  let adminToken: string;
  let managerToken: string;
  let repToken: string;
  let repId: string;
  let leadId: string;
  let managerLeadId: string;
  let opportunityId: string;
  let leadActivity: Activity;
  let opportunityActivity: Activity;
  let overdueActivity: Activity;
  let upcomingActivity: Activity;

  const token = `a${Date.now()}`;

  beforeAll(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    await runMigrations(pool);
    await runSeed(pool);
    await pool.end();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();

    const admin = await login('admin@demo.com');
    adminToken = admin.accessToken;
    const manager = await login('manager@demo.com');
    managerToken = manager.accessToken;
    const rep = await login('rep@demo.com');
    repToken = rep.accessToken;
    repId = rep.user.id;

    const lead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(repToken))
      .send({
        first_name: 'Ada',
        last_name: `Activity${token}`,
        company: `Activity Co ${token}`,
        email: `activity.${token}@example.com`,
      });

    expect(lead.status).toBe(201);
    leadId = lead.body.lead.id;

    const managerLead = await request(app.getHttpServer())
      .post('/leads')
      .set(as(managerToken))
      .send({
        first_name: 'Grace',
        last_name: `ManagerActivity${token}`,
        company: `Manager Activity Co ${token}`,
        email: `manager.activity.${token}@example.com`,
      });

    expect(managerLead.status).toBe(201);
    managerLeadId = managerLead.body.lead.id;

    const opportunity = await request(app.getHttpServer())
      .post('/opportunities')
      .set(as(repToken))
      .send({ title: `Activity deal ${token}` });

    expect(opportunity.status).toBe(201);
    opportunityId = opportunity.body.opportunity.id;
  });

  afterAll(async () => {
    await app.close();
  });

  function login(email: string) {
    return request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'Demo@1234' })
      .then((response) => response.body);
  }

  function as(accessToken: string) {
    return { Authorization: `Bearer ${accessToken}` };
  }

  function hoursFromNow(hours: number): string {
    return new Date(Date.now() + hours * 3_600_000).toISOString();
  }

  it('creates and lists activities for leads and opportunities', async () => {
    const created = await request(app.getHttpServer())
      .post('/activities')
      .set(as(repToken))
      .send({
        type: 'call',
        subject: `Discovery call ${token}`,
        notes: 'Discuss the renewal timeline.',
        due_at: hoursFromNow(24),
        related_type: 'lead',
        related_id: leadId,
      });

    expect(created.status).toBe(201);
    expect(created.body.activity).toMatchObject({
      type: 'call',
      subject: `Discovery call ${token}`,
      notes: 'Discuss the renewal timeline.',
      completed_at: null,
      recurrence: null,
      owner_id: repId,
      related_type: 'lead',
      related_id: leadId,
    });
    expect(created.body.activity.owner).toMatchObject({ id: repId });
    leadActivity = created.body.activity;

    const opportunityCreated = await request(app.getHttpServer())
      .post('/activities')
      .set(as(repToken))
      .send({
        type: 'meeting',
        subject: `Deal review ${token}`,
        due_at: hoursFromNow(48),
        related_type: 'opportunity',
        related_id: opportunityId,
      });

    expect(opportunityCreated.status).toBe(201);
    expect(opportunityCreated.body.activity).toMatchObject({
      type: 'meeting',
      related_type: 'opportunity',
      related_id: opportunityId,
      owner_id: repId,
    });
    opportunityActivity = opportunityCreated.body.activity;

    const leadList = await request(app.getHttpServer())
      .get(`/activities?related_type=lead&related_id=${leadId}&limit=100`)
      .set(as(repToken));

    expect(leadList.status).toBe(200);
    expect(leadList.body.total).toBe(1);
    expect(leadList.body.items[0].id).toBe(leadActivity.id);

    const opportunityList = await request(app.getHttpServer())
      .get(
        `/activities?related_type=opportunity&related_id=${opportunityId}&limit=100`,
      )
      .set(as(repToken));

    expect(opportunityList.status).toBe(200);
    expect(opportunityList.body.total).toBe(1);
    expect(opportunityList.body.items[0].id).toBe(opportunityActivity.id);

    const badType = await request(app.getHttpServer())
      .post('/activities')
      .set(as(repToken))
      .send({
        type: 'note',
        subject: 'Not an activity',
        related_type: 'lead',
        related_id: leadId,
      });

    expect(badType.status).toBe(400);
    expect(badType.body.error.fields.type).toBeDefined();

    const missingSubject = await request(app.getHttpServer())
      .post('/activities')
      .set(as(repToken))
      .send({
        type: 'task',
        related_type: 'lead',
        related_id: leadId,
      });

    expect(missingSubject.status).toBe(400);
    expect(missingSubject.body.error.fields.subject).toBeDefined();

    const badDueDate = await request(app.getHttpServer())
      .post('/activities')
      .set(as(repToken))
      .send({
        type: 'task',
        subject: 'Bad due date',
        due_at: 'not-a-date',
        related_type: 'lead',
        related_id: leadId,
      });

    expect(badDueDate.status).toBe(400);
    expect(badDueDate.body.error.fields.due_at).toBeDefined();

    const badParentType = await request(app.getHttpServer())
      .post('/activities')
      .set(as(repToken))
      .send({
        type: 'task',
        subject: 'Bad parent',
        related_type: 'booking',
        related_id: leadId,
      });

    expect(badParentType.status).toBe(400);
    expect(badParentType.body.error.fields.related_type).toBeDefined();
  });

  it('filters upcoming and overdue work and completes it for both records', async () => {
    const overdue = await request(app.getHttpServer())
      .post('/activities')
      .set(as(repToken))
      .send({
        type: 'task',
        subject: `Overdue task ${token}`,
        due_at: hoursFromNow(-2),
        related_type: 'lead',
        related_id: leadId,
      });

    expect(overdue.status).toBe(201);
    overdueActivity = overdue.body.activity;

    const upcoming = await request(app.getHttpServer())
      .post('/activities')
      .set(as(repToken))
      .send({
        type: 'email',
        subject: `Upcoming email ${token}`,
        due_at: hoursFromNow(72),
        related_type: 'lead',
        related_id: leadId,
      });

    expect(upcoming.status).toBe(201);
    upcomingActivity = upcoming.body.activity;

    const overdueList = await request(app.getHttpServer())
      .get(
        `/activities?related_type=lead&related_id=${leadId}&filter=overdue&limit=100`,
      )
      .set(as(repToken));

    expect(overdueList.status).toBe(200);
    expect(overdueList.body.total).toBe(1);
    expect(overdueList.body.items[0].id).toBe(overdueActivity.id);

    const upcomingList = await request(app.getHttpServer())
      .get(
        `/activities?related_type=lead&related_id=${leadId}&filter=upcoming&limit=100`,
      )
      .set(as(repToken));

    expect(upcomingList.status).toBe(200);
    const upcomingIds = upcomingList.body.items.map(
      (item: Activity) => item.id,
    );
    expect(upcomingIds).toContain(upcomingActivity.id);
    expect(upcomingIds).toContain(leadActivity.id);
    expect(upcomingIds).not.toContain(overdueActivity.id);

    const completed = await request(app.getHttpServer())
      .post(`/activities/${leadActivity.id}/complete`)
      .set(as(repToken));

    expect(completed.status).toBe(200);
    expect(completed.body.activity.completed_at).not.toBeNull();

    const completedOpportunity = await request(app.getHttpServer())
      .post(`/activities/${opportunityActivity.id}/complete`)
      .set(as(repToken));

    expect(completedOpportunity.status).toBe(200);
    expect(completedOpportunity.body.activity.completed_at).not.toBeNull();

    const completedList = await request(app.getHttpServer())
      .get(
        `/activities?related_type=lead&related_id=${leadId}&filter=completed&limit=100`,
      )
      .set(as(repToken));

    expect(completedList.body.total).toBe(1);
    expect(completedList.body.items[0].id).toBe(leadActivity.id);

    const completedOpportunityList = await request(app.getHttpServer())
      .get(
        `/activities?related_type=opportunity&related_id=${opportunityId}&filter=completed&limit=100`,
      )
      .set(as(repToken));

    expect(completedOpportunityList.body.total).toBe(1);
    expect(completedOpportunityList.body.items[0].id).toBe(
      opportunityActivity.id,
    );

    const completedAgain = await request(app.getHttpServer())
      .post(`/activities/${leadActivity.id}/complete`)
      .set(as(repToken));

    expect(completedAgain.status).toBe(200);
    expect(completedAgain.body.activity.completed_at).toBe(
      completed.body.activity.completed_at,
    );

    const updated = await request(app.getHttpServer())
      .patch(`/activities/${overdueActivity.id}`)
      .set(as(repToken))
      .send({
        type: 'call',
        subject: `Updated overdue task ${token}`,
        notes: 'Left a voicemail.',
      });

    expect(updated.status).toBe(200);
    expect(updated.body.activity).toMatchObject({
      type: 'call',
      subject: `Updated overdue task ${token}`,
      notes: 'Left a voicemail.',
      related_type: 'lead',
      related_id: leadId,
    });

    const updatedOpportunity = await request(app.getHttpServer())
      .patch(`/activities/${opportunityActivity.id}`)
      .set(as(repToken))
      .send({
        subject: `Updated deal review ${token}`,
        notes: 'Moved the review after the pricing call.',
      });

    expect(updatedOpportunity.status).toBe(200);
    expect(updatedOpportunity.body.activity).toMatchObject({
      subject: `Updated deal review ${token}`,
      notes: 'Moved the review after the pricing call.',
      related_type: 'opportunity',
      related_id: opportunityId,
      completed_at: expect.any(String),
    });

    const moveParent = await request(app.getHttpServer())
      .patch(`/activities/${overdueActivity.id}`)
      .set(as(repToken))
      .send({ related_type: 'opportunity', related_id: opportunityId });

    expect(moveParent.status).toBe(400);
    expect(moveParent.body.error.fields.related_type).toBeDefined();

    const reopen = await request(app.getHttpServer())
      .patch(`/activities/${leadActivity.id}`)
      .set(as(repToken))
      .send({ completed_at: null });

    expect(reopen.status).toBe(400);
    expect(reopen.body.error.fields.completed_at).toBeDefined();

    const badFilter = await request(app.getHttpServer())
      .get(
        `/activities?related_type=lead&related_id=${leadId}&filter=banana`,
      )
      .set(as(repToken));

    expect(badFilter.status).toBe(400);
    expect(badFilter.body.error.fields.filter).toBeDefined();
  });

  it('scopes activity access through the parent record', async () => {
    const managerCreated = await request(app.getHttpServer())
      .post('/activities')
      .set(as(managerToken))
      .send({
        type: 'task',
        subject: `Manager task ${token}`,
        due_at: hoursFromNow(12),
        related_type: 'lead',
        related_id: leadId,
      });

    expect(managerCreated.status).toBe(201);
    expect(managerCreated.body.activity.owner_id).toBe(repId);

    const repList = await request(app.getHttpServer())
      .get(`/activities?related_type=lead&related_id=${leadId}&limit=100`)
      .set(as(repToken));

    expect(repList.status).toBe(200);
    expect(
      repList.body.items.some(
        (item: Activity) => item.id === managerCreated.body.activity.id,
      ),
    ).toBe(true);

    const hiddenActivity = await request(app.getHttpServer())
      .post('/activities')
      .set(as(managerToken))
      .send({
        type: 'task',
        subject: `Hidden task ${token}`,
        related_type: 'lead',
        related_id: managerLeadId,
      });

    expect(hiddenActivity.status).toBe(201);

    const foreignList = await request(app.getHttpServer())
      .get(`/activities?related_type=lead&related_id=${managerLeadId}`)
      .set(as(repToken));

    expect(foreignList.status).toBe(404);

    const foreignCreate = await request(app.getHttpServer())
      .post('/activities')
      .set(as(repToken))
      .send({
        type: 'task',
        subject: `Foreign task ${token}`,
        related_type: 'lead',
        related_id: managerLeadId,
      });

    expect(foreignCreate.status).toBe(404);

    const foreignUpdate = await request(app.getHttpServer())
      .patch(`/activities/${hiddenActivity.body.activity.id}`)
      .set(as(repToken))
      .send({ subject: `Hijacked ${token}` });

    expect(foreignUpdate.status).toBe(404);

    const foreignComplete = await request(app.getHttpServer())
      .post(`/activities/${hiddenActivity.body.activity.id}/complete`)
      .set(as(repToken));

    expect(foreignComplete.status).toBe(404);

    const adminList = await request(app.getHttpServer())
      .get(`/activities?related_type=lead&related_id=${managerLeadId}`)
      .set(as(adminToken));

    expect(adminList.status).toBe(200);
    expect(adminList.body.total).toBe(1);

    const missing = await request(app.getHttpServer())
      .get(
        `/activities?related_type=lead&related_id=00000000-0000-4000-8000-000000000000`,
      )
      .set(as(repToken));

    expect(missing.status).toBe(404);

    const unauthenticated = await request(app.getHttpServer()).get(
      `/activities?related_type=lead&related_id=${leadId}`,
    );

    expect(unauthenticated.status).toBe(401);
  });
});
