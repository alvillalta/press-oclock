"""rename mail sender to sender_email and add sender_name

Revision ID: 7c4e1a9b2d3f
Revises: 03f29e4bd2ce
Create Date: 2026-12-09 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
import sqlmodel.sql.sqltypes


# revision identifiers, used by Alembic.
revision = '7c4e1a9b2d3f'
down_revision = '03f29e4bd2ce'
branch_labels = None
depends_on = None

MAIL_TABLES = ('mail', 'mail_stage')


# Escrita a mano: autogenerate borraría sender y crearía sender_email, perdiendo los emails existentes.
# Los correos ya guardados no tienen nombre de remitente, así que sender_name queda en NULL
def upgrade():
    for table in MAIL_TABLES:
        op.alter_column(table, 'sender', new_column_name='sender_email')
        op.add_column(
            table,
            sa.Column('sender_name', sqlmodel.sql.sqltypes.AutoString(length=255), nullable=True),
        )


def downgrade():
    for table in MAIL_TABLES:
        op.drop_column(table, 'sender_name')
        op.alter_column(table, 'sender_email', new_column_name='sender')
